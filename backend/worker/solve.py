"""CP-SAT: จัดตารางด้วยเงื่อนไขฐาน + เงื่อนไขสวิตช์ 5 ข้อ (CLAUDE_b.md หมวด 3 และ 6)
โหมด backend: อ่าน JSON จาก stdin แล้วพิมพ์ JSON ผลลัพธ์ออก stdout · โหมด CLI: python solve.py input.json --out output.csv"""
import json, sys, time, csv, argparse
from collections import defaultdict
from ortools.sat.python import cp_model
from diagnose import diagnose


def solve(data, time_limit=30.0, seed=1, workers=8):
    t0 = time.perf_counter()
    cfg = data["config"]
    rules = data.get("rules") or {}
    rule_cfg = data.get("ruleConfig") or {}

    use_room_type = bool(rules.get("room.type_match"))
    use_leader_meeting = bool(rules.get("teacher.leader_meeting"))
    use_activity_lock = bool(rules.get("time.activity_lock"))

    slots = data["timeslots"]
    usable = [s for s in slots if int(s["period"]) != cfg["lunchPeriod"]]
    days = sorted({s["day"] for s in usable}, key=[s["day"] for s in slots].index)
    day_slots = {
        d: sorted([s for s in usable if s["day"] == d], key=lambda x: int(x["period"]))
        for d in days
    }
    by_day = {d: [s["timeslot_id"] for s in day_slots[d]] for d in days}
    slot_map = {s["timeslot_id"]: s for s in usable}
    events = data["events"]

    # ข้อมูลห้อง
    theory_type = (rule_cfg.get("roomType") or {}).get("theoryType", "Theory")
    all_rooms = [r["room_id"] for r in data["rooms"]]
    theory_rooms = [r["room_id"] for r in data["rooms"] if str(r.get("room_type", "")).strip() == theory_type]
    lab_rooms = [r["room_id"] for r in data["rooms"] if str(r.get("room_type", "")).strip() != theory_type]

    # ข้อมูลประชุม Leader
    lm_cfg = rule_cfg.get("leaderMeeting") or {}
    lm_day = lm_cfg.get("day", "Tue")
    lm_period = int(lm_cfg.get("period", 8))
    lm_roles = {str(r).strip().lower() for r in lm_cfg.get("roles", ["Leader"])}
    leader_ids = {
        t["teacher_id"] for t in data.get("teachers", [])
        if str(t.get("role", "")).strip().lower() in lm_roles
    }
    meeting_slot_ids = {
        s["timeslot_id"] for s in usable
        if s["day"] == lm_day and int(s["period"]) == lm_period
    } if use_leader_meeting else set()

    # ข้อมูลวิชากิจกรรม
    act_cfg = rule_cfg.get("activity") or {}
    act_day = act_cfg.get("day", "Wed")
    act_periods = {int(p) for p in act_cfg.get("periods", [8, 9])}

    m = cp_model.CpModel()

    # สร้างตัวแปร v[eid, sid] (และ v_th, v_pr เมื่อเปิด room.type_match)
    v = {}
    v_th = {}
    v_pr = {}
    allowed_slots_of = {}

    for e in events:
        eid = e["eventId"]
        cands = e["teacher_ids"]
        if not cands:
            return {"status": "MODEL_INVALID", "reason": f"{eid} ไม่มีครู"}

        # กำหนดช่องเวลาที่อนุญาตสำหรับ event นี้
        if use_activity_lock and e.get("isActivity"):
            allowed = [s for s in usable if s["day"] == act_day and int(s["period"]) in act_periods]
        else:
            allowed = usable

        # ถ้ามีครูคนเดียวและเป็น Leader + เปิด leader_meeting → ตัดช่องประชุมออก
        if use_leader_meeting and len(cands) == 1 and cands[0] in leader_ids:
            allowed = [s for s in allowed if s["timeslot_id"] not in meeting_slot_ids]

        if len(allowed) < e["periods"]:
            return {"status": "INFEASIBLE", "buildSeconds": round(time.perf_counter() - t0, 3), "searchSeconds": 0.0, "seed": seed, "workers": workers}

        allowed_slots_of[eid] = allowed
        no_room = bool(e.get("isHomeroom") or e.get("isActivity"))

        if use_room_type and not no_room:
            for s in allowed:
                sid = s["timeslot_id"]
                vars_in_slot = []
                if e["theory"] > 0:
                    v_th[eid, sid] = m.NewBoolVar(f"vth_{eid}_{sid}")
                    vars_in_slot.append(v_th[eid, sid])
                if e["practice"] > 0:
                    v_pr[eid, sid] = m.NewBoolVar(f"vpr_{eid}_{sid}")
                    vars_in_slot.append(v_pr[eid, sid])
                if len(vars_in_slot) == 2:
                    v[eid, sid] = m.NewBoolVar(f"v_{eid}_{sid}")
                    m.Add(v[eid, sid] == v_th[eid, sid] + v_pr[eid, sid])
                else:
                    v[eid, sid] = vars_in_slot[0]
            if e["theory"] > 0:
                m.Add(sum(v_th[eid, s["timeslot_id"]] for s in allowed) == e["theory"])
            if e["practice"] > 0:
                m.Add(sum(v_pr[eid, s["timeslot_id"]] for s in allowed) == e["practice"])
        else:
            for s in allowed:
                sid = s["timeslot_id"]
                v[eid, sid] = m.NewBoolVar(f"v_{eid}_{sid}")
            m.Add(sum(v[eid, s["timeslot_id"]] for s in allowed) == e["periods"])

    # Hard Constraint: วิชาที่มี >= 2 คาบ ต้องเรียนต่อเนื่องติดกันอย่างน้อยวันละ 2 คาบ (เกิน 3 คาบได้ ไม่ข้ามพักเที่ยง และไม่เหลือเศษ 1 คาบ)
    min_block = int(cfg.get("minBlockPerDay", 2))
    for e in events:
        if e.get("isHomeroom") or e["periods"] < min_block:
            continue
        eid = e["eventId"]
        for d in days:
            d_slots = [s for s in day_slots[d] if (eid, s["timeslot_id"]) in v]
            if not d_slots:
                continue
            if len(d_slots) < min_block:
                for s in d_slots:
                    m.Add(v[eid, s["timeslot_id"]] == 0)
                continue
            active_d = m.NewBoolVar(f"act_{eid}_{d}")
            d_vars = [v[eid, s["timeslot_id"]] for s in d_slots]
            m.Add(sum(d_vars) >= min_block * active_d)
            m.Add(sum(d_vars) <= len(d_slots) * active_d)
            starts = []
            for k, s in enumerate(d_slots):
                st_k = m.NewBoolVar(f"st_{eid}_{d}_{k}")
                is_cont = k > 0 and int(s["period"]) == int(d_slots[k - 1]["period"]) + 1
                if is_cont:
                    m.Add(v[eid, s["timeslot_id"]] - v[eid, d_slots[k - 1]["timeslot_id"]] <= st_k)
                else:
                    m.Add(v[eid, s["timeslot_id"]] <= st_k)
                starts.append(st_k)
            m.Add(sum(starts) <= active_d)

    # กลุ่มไม่ชน + ไม่เกิน N คาบ/วัน/กลุ่ม
    by_group = defaultdict(list)
    for e in events:
        for g in e["group_ids"]:
            by_group[g].append(e["eventId"])
    for g, eids in by_group.items():
        for s in usable:
            sid = s["timeslot_id"]
            vars_g = [v[i, sid] for i in eids if (i, sid) in v]
            if len(vars_g) > 1:
                m.AddAtMostOne(vars_g)
        for d, tids in by_day.items():
            vars_d = [v[i, t] for i in eids for t in tids if (i, t) in v]
            if len(vars_d) > cfg["maxPeriodsPerDay"]:
                m.Add(sum(vars_d) <= cfg["maxPeriodsPerDay"])

    # ครู: event ละ 1 คน จากครูใน teach · ครูไม่ชนเวลา · Leader ห้ามสอนช่องประชุม
    y = {}
    by_teacher = defaultdict(list)
    for e in events:
        eid = e["eventId"]
        cands = e["teacher_ids"]
        for t in cands:
            y[eid, t] = m.NewBoolVar(f"y_{eid}_{t}")
            by_teacher[t].append(eid)
        m.AddExactlyOne(y[eid, t] for t in cands)
        if use_leader_meeting and len(cands) > 1:
            for t in cands:
                if t in leader_ids:
                    for sid in meeting_slot_ids:
                        if (eid, sid) in v:
                            m.AddBoolOr([v[eid, sid].Not(), y[eid, t].Not()])

    for t, eids in by_teacher.items():
        if len(eids) <= 1:
            continue
        for s in usable:
            sid = s["timeslot_id"]
            bs = []
            for i in eids:
                if (i, sid) not in v:
                    continue
                b = m.NewBoolVar(f"b_{i}_{t}_{sid}")
                m.AddBoolOr([v[i, sid].Not(), y[i, t].Not(), b])  # v ∧ y → b
                bs.append(b)
            if len(bs) > 1:
                m.AddAtMostOne(bs)

    # ห้อง: จำนวน event ที่ใช้ห้องต่อช่อง ≤ จำนวนห้อง (แยก Theory/Lab เมื่อเปิด room.type_match)
    room_events = [e for e in events if not (e.get("isHomeroom") or e.get("isActivity"))]
    for s in usable:
        sid = s["timeslot_id"]
        if use_room_type:
            th_vars = [v_th[e["eventId"], sid] for e in room_events if (e["eventId"], sid) in v_th]
            pr_vars = [v_pr[e["eventId"], sid] for e in room_events if (e["eventId"], sid) in v_pr]
            if len(th_vars) > len(theory_rooms):
                m.Add(sum(th_vars) <= len(theory_rooms))
            if len(pr_vars) > len(lab_rooms):
                m.Add(sum(pr_vars) <= len(lab_rooms))
        else:
            r_vars = [v[e["eventId"], sid] for e in room_events if (e["eventId"], sid) in v]
            if len(r_vars) > len(all_rooms):
                m.Add(sum(r_vars) <= len(all_rooms))

    build = time.perf_counter() - t0
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.random_seed = seed
    solver.parameters.num_workers = workers
    solver.parameters.interleave_search = True
    t1 = time.perf_counter()
    st = solver.Solve(m)
    search = time.perf_counter() - t1
    name = solver.StatusName(st)
    out = {"status": name, "buildSeconds": round(build, 3), "searchSeconds": round(search, 3),
           "seed": seed, "workers": workers}
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return out

    teacher_of = {e["eventId"]: next(t for t in e["teacher_ids"] if solver.Value(y[e["eventId"], t])) for e in events}

    # แยกผลการวางตามช่องเวลา
    placed_th = defaultdict(list)
    placed_pr = defaultdict(list)
    placed_noroom = defaultdict(list)
    placed_any = defaultdict(list)
    slot_of = defaultdict(list)

    for s in usable:
        sid = s["timeslot_id"]
        for e in events:
            eid = e["eventId"]
            if (eid, sid) in v and solver.Value(v[eid, sid]):
                slot_of[eid].append(sid)
                if e.get("isHomeroom") or e.get("isActivity"):
                    placed_noroom[sid].append(e)
                elif use_room_type:
                    if (eid, sid) in v_th and solver.Value(v_th[eid, sid]):
                        placed_th[sid].append(e)
                    else:
                        placed_pr[sid].append(e)
                else:
                    placed_any[sid].append(e)

    out_events = []
    for s in usable:
        sid = s["timeslot_id"]
        if use_room_type:
            for e, room in zip(placed_th[sid], theory_rooms):
                k = slot_of[e["eventId"]].index(sid)
                out_events.append({
                    "eventId": f"{e['eventId']}#{k + 1}", "subject_id": e["subject_id"], "kind": "theory",
                    "teacher_id": teacher_of[e["eventId"]], "room_id": room,
                    "timeslot_id": sid, "group_ids": e["group_ids"],
                })
            for e, room in zip(placed_pr[sid], lab_rooms):
                k = slot_of[e["eventId"]].index(sid)
                out_events.append({
                    "eventId": f"{e['eventId']}#{k + 1}", "subject_id": e["subject_id"], "kind": "practice",
                    "teacher_id": teacher_of[e["eventId"]], "room_id": room,
                    "timeslot_id": sid, "group_ids": e["group_ids"],
                })
        else:
            for e, room in zip(placed_any[sid], all_rooms):
                k = slot_of[e["eventId"]].index(sid)
                kind = "theory" if k < e["theory"] else "practice"
                out_events.append({
                    "eventId": f"{e['eventId']}#{k + 1}", "subject_id": e["subject_id"], "kind": kind,
                    "teacher_id": teacher_of[e["eventId"]], "room_id": room,
                    "timeslot_id": sid, "group_ids": e["group_ids"],
                })
        for e in placed_noroom[sid]:
            k = slot_of[e["eventId"]].index(sid)
            kind = "homeroom" if e.get("isHomeroom") else "activity"
            out_events.append({
                "eventId": f"{e['eventId']}#{k + 1}", "subject_id": e["subject_id"], "kind": kind,
                "teacher_id": teacher_of[e["eventId"]], "room_id": None,
                "timeslot_id": sid, "group_ids": e["group_ids"],
            })

    out_events.sort(key=lambda x: (int(x["timeslot_id"]), x["eventId"]))
    out["events"] = out_events
    return out


def to_rows(events):
    rows = [[g, ev["timeslot_id"], ev["subject_id"], ev["teacher_id"], ev["room_id"] or ""] for ev in events for g in ev["group_ids"]]
    rows.sort(key=lambda r: (r[0], int(r[1])))
    return rows


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("input", nargs="?", help="ไฟล์ JSON (ไม่ใส่ = โหมด backend: stdin → stdout)")
    ap.add_argument("--out", default="output.csv")
    ap.add_argument("--time", type=float, default=30); ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--workers", type=int, default=8)
    a = ap.parse_args()
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    if a.input is None:
        payload = json.load(sys.stdin)
        p = payload.get("params", {})
        res = solve(payload, p.get("timeLimit", 30), p.get("seed", 1), p.get("workers", 4))
        if res.get("status") == "INFEASIBLE":
            res["diagnosis"] = diagnose(payload, solve)
        json.dump(res, sys.stdout, ensure_ascii=False)
        sys.exit(0)
    res = solve(json.load(open(a.input, encoding="utf-8")), a.time, a.seed, a.workers)
    evs = res.pop("events", None)
    print(json.dumps(res, ensure_ascii=False))
    if evs is not None:
        with open(a.out, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f); w.writerow(["group_id", "timeslot_id", "subject_id", "teacher_id", "room_id"]); w.writerows(to_rows(evs))
    else:
        sys.exit(2)
