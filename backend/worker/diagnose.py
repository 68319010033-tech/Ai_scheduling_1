"""วินิจฉัยสาเหตุเมื่อ CP-SAT คืน INFEASIBLE (CLAUDE_b.md หมวด 5 และ 6)
คืนรายการ [{ "rules": [...], "groups": [...], "message": "..." }]"""
from collections import defaultdict

RULE_NAMES = {
    "room.type_match": "ห้องเรียนตรงประเภทคาบ (ทฤษฎี/ปฏิบัติ)",
    "teacher.leader_meeting": "Leader ประชุมวันอังคาร คาบ 8",
    "class.homeroom": "Homeroom พบครูที่ปรึกษาอย่างน้อย 1 ชม./สัปดาห์",
    "time.activity_lock": "วิชากิจกรรมวันพุธ คาบ 8–9",
    "class.shared_groups": "เรียนร่วมหลายกลุ่ม",
}


def _clone_without_rule(data, rule_id):
    sub = dict(data)
    rules = dict(data.get("rules") or {})
    rules[rule_id] = False
    sub["rules"] = rules
    if rule_id == "class.homeroom":
        sub["events"] = [e for e in data["events"] if not e.get("isHomeroom")]
    return sub


def _clone_base_only(data):
    sub = dict(data)
    sub["rules"] = {}
    sub["events"] = [e for e in data["events"] if not e.get("isHomeroom")]
    return sub


def diagnose(data, solve_fn):
    findings = []
    cfg = data["config"]
    rules = data.get("rules") or {}
    rule_cfg = data.get("ruleConfig") or {}
    slots = data["timeslots"]
    usable = [s for s in slots if int(s["period"]) != cfg["lunchPeriod"]]
    days = {s["day"] for s in usable}
    events = data["events"]

    # 1) Pre-check เชิงปริมาณ (<50ms)
    # 1.1 ภาระกลุ่มเกินเพดานสัปดาห์
    group_periods = defaultdict(int)
    for e in events:
        for g in e["group_ids"]:
            group_periods[g] += e["periods"]
    max_week = min(len(usable), len(days) * cfg["maxPeriodsPerDay"])
    for g, p in sorted(group_periods.items()):
        if p > max_week:
            findings.append({
                "rules": ["base.max_per_day"],
                "groups": [g],
                "message": f"กลุ่ม {g} มีคาบรวม {p} คาบ เกินช่องเวลาสูงสุดในสัปดาห์ ({max_week} คาบ)",
            })

    # 1.2 ครูสอนคนเดียวงานเกินช่องว่าง (รวมผลกระทบประชุม Leader)
    lm_cfg = rule_cfg.get("leaderMeeting") or {}
    lm_roles = {str(r).strip().lower() for r in lm_cfg.get("roles", ["Leader"])}
    lm_day = lm_cfg.get("day", "Tue")
    lm_period = int(lm_cfg.get("period", 8))
    use_lm = bool(rules.get("teacher.leader_meeting"))
    meeting_cnt = sum(1 for s in usable if s["day"] == lm_day and int(s["period"]) == lm_period) if use_lm else 0
    leader_ids = {t["teacher_id"] for t in data.get("teachers", []) if str(t.get("role", "")).strip().lower() in lm_roles}

    sole_teacher_load = defaultdict(int)
    sole_teacher_groups = defaultdict(set)
    for e in events:
        if len(e["teacher_ids"]) == 1:
            t = e["teacher_ids"][0]
            sole_teacher_load[t] += e["periods"]
            sole_teacher_groups[t].update(e["group_ids"])

    for t, load in sorted(sole_teacher_load.items()):
        avail = len(usable) - (meeting_cnt if t in leader_ids else 0)
        if load > avail:
            rule_refs = ["teacher.leader_meeting"] if (t in leader_ids and use_lm) else ["base.teacher_clash"]
            findings.append({
                "rules": rule_refs,
                "groups": sorted(sole_teacher_groups[t]),
                "message": f"ครู {t} มีภาระสอนบังคับ {load} คาบ เกินช่องเวลาที่ว่าง ({avail} คาบ) — ลองเปิดเรียนร่วมในวิชาที่สอนหลายกลุ่ม",
            })

    # 1.3 ห้องไม่พอ (รวม หรือ แยก Theory/Lab)
    room_events = [e for e in events if not (e.get("isHomeroom") or e.get("isActivity"))]
    if rules.get("room.type_match"):
        theory_type = (rule_cfg.get("roomType") or {}).get("theoryType", "Theory")
        n_th = sum(1 for r in data["rooms"] if str(r.get("room_type", "")).strip() == theory_type)
        n_pr = len(data["rooms"]) - n_th
        need_th = sum(e["theory"] for e in room_events)
        need_pr = sum(e["practice"] for e in room_events)
        if need_th > n_th * len(usable):
            findings.append({
                "rules": ["room.type_match"],
                "groups": [],
                "message": f"คาบทฤษฎีรวม {need_th} คาบ เกินความจุห้อง {theory_type} ทั้งสัปดาห์ ({n_th * len(usable)} คาบ)",
            })
        if need_pr > n_pr * len(usable):
            findings.append({
                "rules": ["room.type_match"],
                "groups": [],
                "message": f"คาบปฏิบัติรวม {need_pr} คาบ เกินความจุห้องปฏิบัติทั้งสัปดาห์ ({n_pr * len(usable)} คาบ)",
            })
    else:
        need_all = sum(e["periods"] for e in room_events)
        cap_all = len(data["rooms"]) * len(usable)
        if need_all > cap_all:
            findings.append({
                "rules": ["base.room_clash"],
                "groups": [],
                "message": f"คาบเรียนรวม {need_all} คาบ เกินความจุห้องทั้งหมดในสัปดาห์ ({cap_all} คาบ)",
            })

    # 1.4 วิชากิจกรรมเกินช่องที่ล็อก
    if rules.get("time.activity_lock"):
        act_cfg = rule_cfg.get("activity") or {}
        act_day = act_cfg.get("day", "Wed")
        act_periods = {int(p) for p in act_cfg.get("periods", [8, 9])}
        act_slots = [s for s in usable if s["day"] == act_day and int(s["period"]) in act_periods]
        act_by_group = defaultdict(int)
        for e in events:
            if e.get("isActivity"):
                for g in e["group_ids"]:
                    act_by_group[g] += e["periods"]
        for g, p in sorted(act_by_group.items()):
            if p > len(act_slots):
                findings.append({
                    "rules": ["time.activity_lock"],
                    "groups": [g],
                    "message": f"กลุ่ม {g} มีวิชากิจกรรม {p} คาบ เกินช่องเวลาที่ล็อกไว้ ({len(act_slots)} ช่อง)",
                })

    # 2) Leave-one-out: ทดลองปิดเงื่อนไขสวิตช์ทีละข้อ
    active = [r for r in ("room.type_match", "teacher.leader_meeting", "class.homeroom", "time.activity_lock") if rules.get(r)]
    relaxed_pass = []
    for r in active:
        res = solve_fn(_clone_without_rule(data, r), time_limit=3.0, seed=1, workers=2)
        if res.get("status") in ("OPTIMAL", "FEASIBLE"):
            relaxed_pass.append(r)
            findings.append({
                "rules": [r],
                "groups": [],
                "message": f"เงื่อนไข '{RULE_NAMES.get(r, r)}' ขัดกับข้อมูลหรือเงื่อนไขอื่น (เมื่อปิดข้อนี้สามารถจัดตารางได้)",
            })

    # ถ้ามีหลายข้อเปิดอยู่ แต่ปิดทีละข้อแล้วยังจัดไม่ได้ → ลองปิดทั้งหมดเหลือเงื่อนไขฐาน
    if len(active) > 1 and not relaxed_pass:
        base_res = solve_fn(_clone_base_only(data), time_limit=3.0, seed=1, workers=2)
        if base_res.get("status") in ("OPTIMAL", "FEASIBLE"):
            findings.append({
                "rules": active,
                "groups": [],
                "message": "เงื่อนไขสวิตช์หลายข้อขัดแย้งกันเอง (เมื่อปิดเงื่อนไขสวิตช์ทั้งหมดสามารถจัดตารางได้)",
            })
        elif not findings:
            findings.append({
                "rules": ["base"],
                "groups": [],
                "message": "ข้อมูลพื้นฐานยังไม่สามารถจัดตารางได้แม้ปิดเงื่อนไขสวิตช์ทั้งหมด",
            })
    elif not active and not findings:
        findings.append({
            "rules": ["base"],
            "groups": [],
            "message": "ข้อมูลพื้นฐานขัดแย้งกัน ไม่สามารถจัดตารางได้",
        })

    return findings[:10]
