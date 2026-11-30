"""CP-SAT: จัดตารางด้วยเงื่อนไขฐาน (CLAUDE_b.md หมวด 3 "ฐาน") — ยังไม่มีเงื่อนไขสวิตช์ ยังไม่มีเป้าหมายอ่อน
โหมด backend: อ่าน JSON จาก stdin แล้วพิมพ์ JSON ผลลัพธ์ออก stdout · โหมด CLI: python3 solve.py input.json --out output.csv
ข้อเสนอ [ต้องวัดจริง]: ตัวแปร v[event,slot] ระดับ event + ครูเลือก 1 คน/event · ห้อง = ตรวจความจุต่อช่อง
แล้วจับคู่ห้องหลังได้คำตอบ (ฐานไม่บังคับประเภทห้อง)"""
import json, sys, time, csv, argparse
from collections import defaultdict
from ortools.sat.python import cp_model


def solve(data, time_limit=30.0, seed=1, workers=8):
    t0 = time.perf_counter()
    cfg = data["config"]
    slots = data["timeslots"]
    usable = [s for s in slots if int(s["period"]) != cfg["lunchPeriod"]]
    days = sorted({s["day"] for s in usable}, key=[s["day"] for s in slots].index)
    by_day = {d: [s["timeslot_id"] for s in usable if s["day"] == d] for d in days}
    events = data["events"]
    n_rooms = len(data["rooms"])

    m = cp_model.CpModel()
    v = {(e["eventId"], s["timeslot_id"]): m.NewBoolVar(f"v_{e['eventId']}_{s['timeslot_id']}")
         for e in events for s in usable}
    for e in events:
        m.Add(sum(v[e["eventId"], s["timeslot_id"]] for s in usable) == e["periods"])

    # กลุ่มไม่ชน + ไม่เกิน N คาบ/วัน/กลุ่ม
    by_group = defaultdict(list)
    for e in events:
        for g in e["group_ids"]:
            by_group[g].append(e["eventId"])
    for g, eids in by_group.items():
        for s in usable:
            m.AddAtMostOne(v[i, s["timeslot_id"]] for i in eids)
        for d, tids in by_day.items():
            m.Add(sum(v[i, t] for i in eids for t in tids) <= cfg["maxPeriodsPerDay"])

    # ครู: event ละ 1 คน จากครูใน teach · ครูไม่ชนเวลา
    y = {}
    by_teacher = defaultdict(list)
    for e in events:
        cands = e["teacher_ids"]
        if not cands:
            return {"status": "MODEL_INVALID", "reason": f"{e['eventId']} ไม่มีครู"}
        for t in cands:
            y[e["eventId"], t] = m.NewBoolVar(f"y_{e['eventId']}_{t}")
            by_teacher[t].append(e["eventId"])
        m.AddExactlyOne(y[e["eventId"], t] for t in cands)
    for t, eids in by_teacher.items():
        for s in usable:
            sid = s["timeslot_id"]
            if len(eids) == 1:
                continue  # event เดียว ไม่ชนตัวเอง
            bs = []
            for i in eids:
                b = m.NewBoolVar(f"b_{i}_{t}_{sid}")
                m.AddBoolOr([v[i, sid].Not(), y[i, t].Not(), b])  # v ∧ y → b
                bs.append(b)
            m.AddAtMostOne(bs)

    # ห้อง: จำนวน event ต่อช่อง ≤ จำนวนห้อง (จับคู่ห้องจริงหลังแก้)
    for s in usable:
        m.Add(sum(v[e["eventId"], s["timeslot_id"]] for e in events) <= n_rooms)

    build = time.perf_counter() - t0
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.random_seed = seed
    solver.parameters.num_workers = workers
    t1 = time.perf_counter()
    st = solver.Solve(m)
    search = time.perf_counter() - t1
    name = solver.StatusName(st)
    out = {"status": name, "buildSeconds": round(build, 3), "searchSeconds": round(search, 3),
           "seed": seed, "workers": workers}
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return out

    teacher_of = {e["eventId"]: next(t for t in e["teacher_ids"] if solver.Value(y[e["eventId"], t])) for e in events}
    placed = defaultdict(list)   # slot -> events
    slot_of = defaultdict(list)  # event -> slots (เรียงตามลำดับช่องเวลา)
    for s in usable:
        for e in events:
            if solver.Value(v[e["eventId"], s["timeslot_id"]]):
                placed[s["timeslot_id"]].append(e)
                slot_of[e["eventId"]].append(s["timeslot_id"])
    rooms = [r["room_id"] for r in data["rooms"]]
    out_events = []
    for sid, es in placed.items():
        for e, room in zip(es, rooms):  # ฐาน: ห้องไหนก็ได้ ไม่ซ้อนในช่องเดียวกัน
            k = slot_of[e["eventId"]].index(sid)
            # kind: [ข้อเสนอ] ฐานยังไม่แยกทฤษฎี/ปฏิบัติรายคาบ → ทฤษฎีก่อนตามจำนวน theory แล้วที่เหลือเป็นปฏิบัติ
            kind = "activity" if e.get("isActivity") else ("theory" if k < e["theory"] else "practice")
            out_events.append({"eventId": f"{e['eventId']}#{k + 1}", "subject_id": e["subject_id"], "kind": kind,
                               "teacher_id": teacher_of[e["eventId"]], "room_id": room,
                               "timeslot_id": sid, "group_ids": e["group_ids"]})
    out_events.sort(key=lambda x: (int(x["timeslot_id"]), x["eventId"]))
    out["events"] = out_events
    return out


def to_rows(events):
    rows = [[g, ev["timeslot_id"], ev["subject_id"], ev["teacher_id"], ev["room_id"]] for ev in events for g in ev["group_ids"]]
    rows.sort(key=lambda r: (r[0], int(r[1])))
    return rows


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("input", nargs="?", help="ไฟล์ JSON (ไม่ใส่ = โหมด backend: stdin → stdout)")
    ap.add_argument("--out", default="output.csv")
    ap.add_argument("--time", type=float, default=30); ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--workers", type=int, default=8)
    a = ap.parse_args()
    # Windows: stdin/stdout ใช้โค้ดเพจเครื่อง (cp874/cp1252) อ่านชื่อครูไทยจาก UTF-8 ไม่ได้ → บังคับ UTF-8
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    if a.input is None:  # payload = {...ข้อมูล..., params:{timeLimit, seed, workers}}
        payload = json.load(sys.stdin)
        p = payload.get("params", {})
        res = solve(payload, p.get("timeLimit", 30), p.get("seed", 1), p.get("workers", 4))
        json.dump(res, sys.stdout, ensure_ascii=False)
        sys.exit(0)
    res = solve(json.load(open(a.input)), a.time, a.seed, a.workers)
    evs = res.pop("events", None)
    print(json.dumps(res, ensure_ascii=False))
    if evs is not None:
        with open(a.out, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f); w.writerow(["group_id", "timeslot_id", "subject_id", "teacher_id", "room_id"]); w.writerows(to_rows(evs))
    else:
        sys.exit(2)