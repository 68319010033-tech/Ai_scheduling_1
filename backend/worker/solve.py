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

    # คำนวณคาบรวมต่อกลุ่ม: กลุ่มที่มีคาบรวม <= จำนวนช่องถึงคาบ 10 จะล็อกให้อยู่ไม่เกินคาบ 10 ทันที
    max_pref_period = int(cfg.get("maxPreferredPeriod", 10))
    pref_usable = [s for s in usable if int(s["period"]) <= max_pref_period]
    group_total = defaultdict(int)
    for e in events:
        for g in e["group_ids"]:
            group_total[g] += e["periods"]
    overflow_groups = {g for g, tot in group_total.items() if tot > len(pref_usable)}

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
        elif all(g in overflow_groups for g in e["group_ids"]):
            allowed = usable
        else:
            allowed = pref_usable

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

    single_teacher = {e["eventId"] for e in events if len(e["teacher_ids"]) == 1}
    for t, eids in by_teacher.items():
        if len(eids) <= 1:
            continue
        for s in usable:
            sid = s["timeslot_id"]
            bs = []
            for i in eids:
                if (i, sid) not in v:
                    continue
                if i in single_teacher:
                    bs.append(v[i, sid])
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
        if len(room_events) > len(all_rooms):
            m.Add(sum(v[e["eventId"], sid] for e in room_events if (e["eventId"], sid) in v) <= len(all_rooms))
        if use_room_type:
            th_vars = [v_th[e["eventId"], sid] for e in room_events if not e["practice"] and (e["eventId"], sid) in v_th]
            pr_vars = [v_pr[e["eventId"], sid] for e in room_events if not e["theory"] and (e["eventId"], sid) in v_pr]
            if len(th_vars) > len(theory_rooms):
                m.Add(sum(th_vars) <= len(theory_rooms))
            if len(pr_vars) > len(lab_rooms):
                m.Add(sum(pr_vars) <= len(lab_rooms))

    # Soft Constraints (ทำใน Step 2 หลังหาคำตอบที่ผ่านทุก Hard Constraint ได้แล้ว):
    # 1) พยายามไม่เกินคาบ maxPreferredPeriod (ค่าเริ่มต้น 10) — โทษสูงมาก เพื่อไม่ให้ลงคาบ 11-12 เว้นแต่จำเป็นจริงๆ
    # 2) คาบว่างต่อกัน (ลดจำนวนช่วงเรียนที่ขาดตอนในแต่ละวันของแต่ละกลุ่ม) + เรียนช่วงเช้า/ต้นวันก่อน
    build = time.perf_counter() - t0
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.random_seed = seed
    solver.parameters.num_workers = workers
    solver.parameters.interleave_search = workers > 1
    if workers == 1:
        solver.parameters.linearization_level = 0
        solver.parameters.search_branching = cp_model.PORTFOLIO_WITH_QUICK_RESTART_SEARCH
    t1 = time.perf_counter()
    st = solver.Solve(m)
    search = time.perf_counter() - t1
    name = solver.StatusName(st)
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {"status": name, "buildSeconds": round(build, 3), "searchSeconds": round(search, 3),
                "seed": seed, "workers": workers}

    # Step 2: ใช้ผลจาก Step 1 เป็น hint แล้ว optimize soft constraints (จำกัดเวลา polish <= 4 วินาที)
    polish_limit = min(4.0, max(1.0, time_limit - search))
    all_vars = list(v.values()) + list(y.values())
    if use_room_type:
        all_vars += list(v_th.values()) + list(v_pr.values())
    for var in dict.fromkeys(all_vars):
        m.AddHint(var, solver.Value(var))

    obj_terms = []
    for g, eids in by_group.items():
        for d in days:
            d_slots = day_slots[d]
            if not d_slots:
                continue
            busy_vars = []
            for s in d_slots:
                sid = s["timeslot_id"]
                p = int(s["period"])
                g_vars = [v[i, sid] for i in eids if (i, sid) in v]
                if not g_vars:
                    busy_vars.append(None)
                    continue
                b_gs = sum(g_vars)
                busy_vars.append(b_gs)
                if p > max_pref_period:
                    obj_terms.append(1000 * b_gs)
                else:
                    obj_terms.append(p * b_gs)
            for k, b_gs in enumerate(busy_vars):
                if b_gs is None:
                    continue
                brk = m.NewBoolVar(f"brk_{g}_{d}_{k}")
                prev_b = busy_vars[k - 1] if k > 0 else None
                if prev_b is not None:
                    m.Add(b_gs - prev_b <= brk)
                else:
                    m.Add(b_gs <= brk)
                obj_terms.append(50 * brk)
    if obj_terms:
        m.Minimize(sum(obj_terms))
        opt_solver = cp_model.CpSolver()
        opt_solver.parameters.max_time_in_seconds = polish_limit
        opt_solver.parameters.random_seed = seed
        opt_solver.parameters.num_workers = workers
        opt_solver.parameters.interleave_search = True
        t2 = time.perf_counter()
        st2 = opt_solver.Solve(m)
        search += time.perf_counter() - t2
        if st2 in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            solver = opt_solver
            name = opt_solver.StatusName(st2)

    out = {"status": name, "buildSeconds": round(build, 3), "searchSeconds": round(search, 3),
           "seed": seed, "workers": workers}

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

    def lesson_key(e):
        return (e["subject_id"], teacher_of[e["eventId"]])

    # Keep lesson kind independent from the room type inherited from a run's first period.
    actual_kind = {}
    if use_room_type:
        room_model = cp_model.CpModel()
        kind_flags = defaultdict(list)
        pool_at = {}
        changes = []
        for day in days:
            previous = {}
            previous_period = None
            for slot in day_slots[day]:
                sid = slot["timeslot_id"]
                period = int(slot["period"])
                if period != (previous_period or 0) + 1:
                    previous = {}
                current = {}
                pools = []
                for original_kind, placements in [(1, placed_th[sid]), (0, placed_pr[sid])]:
                    for e in placements:
                        eid = e["eventId"]
                        kind = original_kind
                        if e["theory"] and e["practice"]:
                            kind = room_model.NewBoolVar("")
                            room_model.AddHint(kind, original_kind)
                            changes.append(1 - kind if original_kind else kind)
                        actual_kind[eid, sid] = kind
                        kind_flags[eid].append(kind)
                        key = lesson_key(e)
                        pool = previous.get(key, kind)
                        current[key] = pool
                        pool_at[eid, sid] = pool
                        pools.append(pool)
                room_model.Add(sum(pools) <= len(theory_rooms))
                room_model.Add(len(pools) - sum(pools) <= len(lab_rooms))
                previous, previous_period = current, period
        for e in room_events:
            room_model.Add(sum(kind_flags[e["eventId"]]) == e["theory"])
        room_model.Minimize(sum(changes))
        room_solver = cp_model.CpSolver()
        room_solver.parameters.num_workers = 1
        room_solver.parameters.max_time_in_seconds = 3
        if room_solver.Solve(room_model) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            return {**out, "status": "UNKNOWN"}
        for sid in slot_map:
            lessons = placed_th[sid] + placed_pr[sid]
            placed_th[sid], placed_pr[sid] = [], []
            for e in lessons:
                pos = (e["eventId"], sid)
                pool = placed_th if room_solver.Value(pool_at[pos]) else placed_pr
                pool[sid].append(e)
                actual_kind[pos] = "theory" if room_solver.Value(actual_kind[pos]) else "practice"

    def _assign_sticky_rooms(event_list, room_pool, prev_room_map):
        used = set()
        assigned = {}
        for e in event_list:
            eid = lesson_key(e)
            pr = prev_room_map.get(eid)
            if pr and pr in room_pool and pr not in used:
                assigned[eid] = pr
                used.add(pr)
        free = [r for r in room_pool if r not in used]
        for e in event_list:
            eid = lesson_key(e)
            if eid not in assigned:
                room = free.pop(0)
                assigned[eid] = room
                used.add(room)
        return assigned

    out_events = []
    for d in days:
        prev_th = {}
        prev_pr = {}
        prev_any = {}
        previous_period = None
        for s in day_slots[d]:
            period = int(s["period"])
            if previous_period != period - 1:
                prev_th, prev_pr, prev_any = {}, {}, {}
            previous_period = period
            sid = s["timeslot_id"]
            if use_room_type:
                prev_th = _assign_sticky_rooms(placed_th[sid], theory_rooms, prev_th)
                for e in placed_th[sid]:
                    k = slot_of[e["eventId"]].index(sid)
                    out_events.append({
                        "eventId": f"{e['eventId']}#{k + 1}", "subject_id": e["subject_id"], "kind": actual_kind[e["eventId"], sid],
                        "teacher_id": teacher_of[e["eventId"]], "room_id": prev_th[lesson_key(e)],
                        "timeslot_id": sid, "group_ids": e["group_ids"],
                    })
                prev_pr = _assign_sticky_rooms(placed_pr[sid], lab_rooms, prev_pr)
                for e in placed_pr[sid]:
                    k = slot_of[e["eventId"]].index(sid)
                    out_events.append({
                        "eventId": f"{e['eventId']}#{k + 1}", "subject_id": e["subject_id"], "kind": actual_kind[e["eventId"], sid],
                        "teacher_id": teacher_of[e["eventId"]], "room_id": prev_pr[lesson_key(e)],
                        "timeslot_id": sid, "group_ids": e["group_ids"],
                    })
            else:
                prev_any = _assign_sticky_rooms(placed_any[sid], all_rooms, prev_any)
                for e in placed_any[sid]:
                    k = slot_of[e["eventId"]].index(sid)
                    kind = "theory" if k < e["theory"] else "practice"
                    out_events.append({
                        "eventId": f"{e['eventId']}#{k + 1}", "subject_id": e["subject_id"], "kind": kind,
                        "teacher_id": teacher_of[e["eventId"]], "room_id": prev_any[lesson_key(e)],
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
