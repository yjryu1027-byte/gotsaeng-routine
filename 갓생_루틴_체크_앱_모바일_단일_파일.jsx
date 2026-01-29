import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Calendar,
  ListChecks,
  BarChart3,
  Download,
  Upload,
  ChevronDown,
  GripVertical,
  Trash2,
  Pencil,
  CheckCircle2,
  Circle,
  Flame,
} from "lucide-react";

// shadcn/ui
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

/**
 * 갓생 루틴 체크 앱 (모바일 최적)
 * - 일자별 체크 (캘린더/날짜 선택)
 * - 요일별 루틴 지정
 * - 주제(그룹)별 루틴 묶기 + 접기/펼치기
 * - 루틴 순서 드래그 변경
 * - 그룹 순서 드래그 변경
 * - 데이터 내보내기/가져오기 (JSON) + CSV(엑셀)
 * - 화면 순서: 갓생 루틴 체크 -> 루틴 목록 -> 스트릭&통계 -> 루틴 추가
 * - 배경: 흰색 고정
 */

// ---------- Utilities ----------
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const pad2 = (n) => String(n).padStart(2, "0");

const toISODate = (d) => {
  const dt = new Date(d);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
};

const fromISODate = (iso) => {
  const [y, m, d] = iso.split("-").map((v) => parseInt(v, 10));
  return new Date(y, m - 1, d);
};

const dayKeyFromISO = (iso) => {
  // 0=일,1=월,...6=토
  return fromISODate(iso).getDay();
};

const weekdayLabels = ["일", "월", "화", "수", "목", "금", "토"];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const safeJSONParse = (text) => {
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch (e) {
    return { ok: false, error: e };
  }
};

const downloadText = (filename, text, mime = "text/plain;charset=utf-8") => {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

const csvEscape = (s) => {
  const str = String(s ?? "");
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
};

const reorder = (arr, fromIndex, toIndex) => {
  const next = [...arr];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
};

// ---------- Storage ----------
const STORAGE_KEY = "gotsaeng_routine_app_v1";

const loadState = () => {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  const parsed = safeJSONParse(raw);
  if (!parsed.ok) return null;
  return parsed.data;
};

const saveState = (state) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
};

// ---------- Default Data ----------
const makeDefaultState = () => {
  const g1 = uid();
  const g2 = uid();
  const r1 = uid();
  const r2 = uid();
  const r3 = uid();

  return {
    version: 1,
    groups: [
      { id: g1, name: "아침 루틴", order: 0, collapsed: false },
      { id: g2, name: "업무/성장", order: 1, collapsed: false },
    ],
    routines: [
      {
        id: r1,
        groupId: g1,
        title: "물 1컵",
        note: "기상 후 바로",
        active: true,
        order: 0,
        weekdays: [1, 2, 3, 4, 5, 6, 0],
      },
      {
        id: r2,
        groupId: g1,
        title: "가벼운 스트레칭 5분",
        note: "목/어깨",
        active: true,
        order: 1,
        weekdays: [1, 2, 3, 4, 5],
      },
      {
        id: r3,
        groupId: g2,
        title: "오늘 할 일 3개 정리",
        note: "가장 중요한 것부터",
        active: true,
        order: 0,
        weekdays: [1, 2, 3, 4, 5],
      },
    ],
    // 체크 기록: { [dateISO]: { [routineId]: boolean } }
    checks: {},
    ui: {
      selectedDateISO: toISODate(new Date()),
      tab: "check",
    },
  };
};

// ---------- Components ----------
function SectionTitle({ icon: Icon, title, right }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <div className="h-9 w-9 rounded-2xl bg-black text-white flex items-center justify-center shadow-sm">
          <Icon className="h-5 w-5" />
        </div>
        <div className="text-lg font-semibold">{title}</div>
      </div>
      {right}
    </div>
  );
}

function Pill({ children }) {
  return (
    <span className="inline-flex items-center rounded-full border px-2.5 py-1 text-xs text-muted-foreground">
      {children}
    </span>
  );
}

function DragHandle() {
  return (
    <div className="p-2 rounded-xl border bg-white active:scale-[0.98]">
      <GripVertical className="h-4 w-4 text-muted-foreground" />
    </div>
  );
}

function WeekdayPicker({ value, onChange }) {
  const set = useMemo(() => new Set(value), [value]);
  const toggle = (d) => {
    const next = new Set(set);
    if (next.has(d)) next.delete(d);
    else next.add(d);
    onChange(Array.from(next).sort((a, b) => a - b));
  };

  return (
    <div className="flex flex-wrap gap-2">
      {weekdayLabels.map((lab, idx) => {
        const active = set.has(idx);
        return (
          <button
            key={idx}
            type="button"
            onClick={() => toggle(idx)}
            className={`h-9 w-9 rounded-2xl border text-sm font-medium transition ${
              active ? "bg-black text-white" : "bg-white text-muted-foreground"
            }`}
            aria-pressed={active}
          >
            {lab}
          </button>
        );
      })}
    </div>
  );
}

function MiniStat({ label, value, icon: Icon }) {
  return (
    <div className="rounded-2xl border bg-white p-3 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="text-xs text-muted-foreground">{label}</div>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
    </div>
  );
}

function App() {
  const [state, setState] = useState(() => loadState() ?? makeDefaultState());

  // Persist
  useEffect(() => {
    saveState(state);
  }, [state]);

  const selectedDateISO = state.ui.selectedDateISO;
  const selectedDow = dayKeyFromISO(selectedDateISO);

  const groupsSorted = useMemo(() => {
    return [...state.groups].sort((a, b) => a.order - b.order);
  }, [state.groups]);

  const routinesByGroup = useMemo(() => {
    const map = new Map();
    for (const g of state.groups) map.set(g.id, []);
    for (const r of state.routines) {
      if (!map.has(r.groupId)) map.set(r.groupId, []);
      map.get(r.groupId).push(r);
    }
    for (const [gid, list] of map.entries()) {
      list.sort((a, b) => a.order - b.order);
      map.set(gid, list);
    }
    return map;
  }, [state.groups, state.routines]);

  const checksForDate = state.checks[selectedDateISO] ?? {};

  const visibleRoutineIdsForDate = useMemo(() => {
    const ids = [];
    for (const g of groupsSorted) {
      const list = routinesByGroup.get(g.id) ?? [];
      for (const r of list) {
        if (!r.active) continue;
        if (!r.weekdays?.includes(selectedDow)) continue;
        ids.push(r.id);
      }
    }
    return ids;
  }, [groupsSorted, routinesByGroup, selectedDow]);

  const progress = useMemo(() => {
    const total = visibleRoutineIdsForDate.length;
    if (total === 0) return { total: 0, done: 0, pct: 0 };
    let done = 0;
    for (const id of visibleRoutineIdsForDate) {
      if (checksForDate[id]) done++;
    }
    return { total, done, pct: Math.round((done / total) * 100) };
  }, [visibleRoutineIdsForDate, checksForDate]);

  const setTab = (tab) => setState((s) => ({ ...s, ui: { ...s.ui, tab } }));

  const setSelectedDateISO = (iso) =>
    setState((s) => ({ ...s, ui: { ...s.ui, selectedDateISO: iso } }));

  const toggleCheck = (routineId) => {
    setState((s) => {
      const prev = s.checks[selectedDateISO] ?? {};
      const nextForDate = { ...prev, [routineId]: !prev[routineId] };
      return {
        ...s,
        checks: {
          ...s.checks,
          [selectedDateISO]: nextForDate,
        },
      };
    });
  };

  const toggleGroupCollapsed = (groupId) => {
    setState((s) => ({
      ...s,
      groups: s.groups.map((g) => (g.id === groupId ? { ...g, collapsed: !g.collapsed } : g)),
    }));
  };

  // --- Drag reorder (HTML5 DnD) ---
  const dragRef = useRef({ type: null, id: null, fromIndex: null, groupId: null });

  const onDragStartGroup = (groupId, fromIndex) => {
    dragRef.current = { type: "group", id: groupId, fromIndex };
  };

  const onDropGroup = (toIndex) => {
    const d = dragRef.current;
    if (d.type !== "group") return;
    const fromIndex = d.fromIndex;
    if (fromIndex === toIndex) return;

    setState((s) => {
      const sorted = [...s.groups].sort((a, b) => a.order - b.order);
      const reordered = reorder(sorted, fromIndex, toIndex).map((g, idx) => ({ ...g, order: idx }));
      return { ...s, groups: reordered };
    });
  };

  const onDragStartRoutine = (routineId, groupId, fromIndex) => {
    dragRef.current = { type: "routine", id: routineId, fromIndex, groupId };
  };

  const onDropRoutine = (groupId, toIndex) => {
    const d = dragRef.current;
    if (d.type !== "routine") return;
    if (d.groupId !== groupId) return;
    const fromIndex = d.fromIndex;
    if (fromIndex === toIndex) return;

    setState((s) => {
      const inGroup = s.routines
        .filter((r) => r.groupId === groupId)
        .sort((a, b) => a.order - b.order);
      const reordered = reorder(inGroup, fromIndex, toIndex);
      const updated = s.routines.map((r) => {
        if (r.groupId !== groupId) return r;
        const idx = reordered.findIndex((x) => x.id === r.id);
        return { ...r, order: idx };
      });
      return { ...s, routines: updated };
    });
  };

  // --- Export / Import ---
  const exportJSON = () => {
    downloadText(`gotsaeng_routine_backup_${selectedDateISO}.json`, JSON.stringify(state, null, 2), "application/json;charset=utf-8");
  };

  const exportCSV = () => {
    // 엑셀용: 체크 기록을 long format으로
    // date, group, routine, active, weekdays, checked, note
    const groupMap = new Map(state.groups.map((g) => [g.id, g.name]));
    const routineMap = new Map(state.routines.map((r) => [r.id, r]));

    const dates = Object.keys(state.checks).sort();
    const rows = [];

    for (const dateISO of dates) {
      const checks = state.checks[dateISO] ?? {};
      for (const r of state.routines) {
        const checked = checks[r.id] ? 1 : 0;
        rows.push({
          date: dateISO,
          group: groupMap.get(r.groupId) ?? "",
          routine: r.title,
          active: r.active ? 1 : 0,
          weekdays: (r.weekdays ?? []).map((d) => weekdayLabels[d]).join(""),
          checked,
          note: r.note ?? "",
        });
      }
    }

    // 만약 기록이 아예 없으면, 오늘 기준 템플릿 1행이라도 만들어줌
    if (rows.length === 0) {
      const dateISO = selectedDateISO;
      for (const r of state.routines) {
        rows.push({
          date: dateISO,
          group: groupMap.get(r.groupId) ?? "",
          routine: r.title,
          active: r.active ? 1 : 0,
          weekdays: (r.weekdays ?? []).map((d) => weekdayLabels[d]).join(""),
          checked: 0,
          note: r.note ?? "",
        });
      }
    }

    const header = ["date", "group", "routine", "active", "weekdays", "checked", "note"];
    const csv = [header.join(",")]
      .concat(
        rows.map((r) =>
          header
            .map((k) => csvEscape(r[k]))
            .join(",")
        )
      )
      .join("\n");

    downloadText(`gotsaeng_routine_backup_${selectedDateISO}.csv`, csv, "text/csv;charset=utf-8");
  };

  const importFileRef = useRef(null);

  const onImportClick = () => importFileRef.current?.click();

  const onImportFile = async (file) => {
    const text = await file.text();
    const parsed = safeJSONParse(text);
    if (!parsed.ok) {
      alert("가져오기 실패: JSON 형식이 아닙니다.");
      return;
    }
    const next = parsed.data;
    if (!next || typeof next !== "object" || !Array.isArray(next.groups) || !Array.isArray(next.routines)) {
      alert("가져오기 실패: 데이터 구조가 올바르지 않습니다.");
      return;
    }
    setState(next);
    alert("가져오기 완료!");
  };

  // --- Stats ---
  const stats = useMemo(() => {
    // streak: 최근 연속으로 '진행률 100%'인 날 수
    const dates = Object.keys(state.checks).sort();
    if (dates.length === 0) {
      return { streak: 0, best: 0, completion7: 0, completion30: 0 };
    }

    const completionByDate = new Map();
    for (const dateISO of dates) {
      const dow = dayKeyFromISO(dateISO);
      const checks = state.checks[dateISO] ?? {};

      // 그 날짜에 해당 요일로 활성 루틴만 대상으로 진행률 계산
      let total = 0;
      let done = 0;
      for (const r of state.routines) {
        if (!r.active) continue;
        if (!r.weekdays?.includes(dow)) continue;
        total++;
        if (checks[r.id]) done++;
      }
      const pct = total === 0 ? 0 : done / total;
      completionByDate.set(dateISO, { total, done, pct });
    }

    const todayISO = toISODate(new Date());
    // streak: today부터 거꾸로 1.0 연속
    let streak = 0;
    for (let i = 0; i < 400; i++) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      const iso = toISODate(dt);
      const v = completionByDate.get(iso);
      if (!v) break;
      if (v.total === 0) break;
      if (v.pct === 1) streak++;
      else break;
    }

    // best streak: dates 범위에서 최대 연속 1.0
    const allDates = Array.from(completionByDate.keys()).sort();
    let best = 0;
    let run = 0;
    // 연속 날짜 판정 위해 실제 날짜 비교
    const isoToNum = (iso) => {
      const d = fromISODate(iso);
      return Math.floor(d.getTime() / 86400000);
    };

    for (let i = 0; i < allDates.length; i++) {
      const iso = allDates[i];
      const v = completionByDate.get(iso);
      const prevIso = i > 0 ? allDates[i - 1] : null;
      const contiguous = prevIso ? isoToNum(iso) === isoToNum(prevIso) + 1 : true;
      if (!contiguous) run = 0;

      if (v.total > 0 && v.pct === 1) {
        run++;
        best = Math.max(best, run);
      } else {
        run = 0;
      }
    }

    const avgCompletion = (days) => {
      const start = new Date();
      start.setDate(start.getDate() - (days - 1));
      let sum = 0;
      let count = 0;
      for (let i = 0; i < days; i++) {
        const dt = new Date(start);
        dt.setDate(start.getDate() + i);
        const iso = toISODate(dt);
        const v = completionByDate.get(iso);
        if (!v || v.total === 0) continue;
        sum += v.pct;
        count++;
      }
      return count === 0 ? 0 : Math.round((sum / count) * 100);
    };

    return {
      streak,
      best,
      completion7: avgCompletion(7),
      completion30: avgCompletion(30),
    };
  }, [state.checks, state.routines]);

  // --- CRUD: Groups & Routines ---
  const [newGroupName, setNewGroupName] = useState("");
  const addGroup = () => {
    const name = newGroupName.trim();
    if (!name) return;
    setState((s) => {
      const maxOrder = s.groups.reduce((m, g) => Math.max(m, g.order), -1);
      return {
        ...s,
        groups: [...s.groups, { id: uid(), name, order: maxOrder + 1, collapsed: false }],
      };
    });
    setNewGroupName("");
  };

  const deleteGroup = (groupId) => {
    if (!confirm("이 그룹을 삭제할까요? 그룹 안의 루틴도 함께 삭제됩니다.")) return;
    setState((s) => ({
      ...s,
      groups: s.groups.filter((g) => g.id !== groupId),
      routines: s.routines.filter((r) => r.groupId !== groupId),
    }));
  };

  const renameGroup = (groupId) => {
    const g = state.groups.find((x) => x.id === groupId);
    const next = prompt("그룹 이름 변경", g?.name ?? "");
    if (next == null) return;
    const name = next.trim();
    if (!name) return;
    setState((s) => ({
      ...s,
      groups: s.groups.map((gg) => (gg.id === groupId ? { ...gg, name } : gg)),
    }));
  };

  const [newRoutine, setNewRoutine] = useState({
    title: "",
    note: "",
    groupId: state.groups[0]?.id ?? "",
    weekdays: [1, 2, 3, 4, 5],
    active: true,
  });

  useEffect(() => {
    // groups가 바뀌면 선택 groupId가 비었을 때 보정
    setNewRoutine((r) => {
      if (r.groupId) return r;
      return { ...r, groupId: state.groups[0]?.id ?? "" };
    });
  }, [state.groups]);

  const addRoutine = () => {
    const title = newRoutine.title.trim();
    if (!title) return;
    const groupId = newRoutine.groupId || state.groups[0]?.id;
    if (!groupId) {
      alert("먼저 그룹을 추가해 주세요.");
      return;
    }

    setState((s) => {
      const inGroup = s.routines.filter((r) => r.groupId === groupId);
      const maxOrder = inGroup.reduce((m, r) => Math.max(m, r.order), -1);
      const routine = {
        id: uid(),
        groupId,
        title,
        note: newRoutine.note.trim(),
        active: !!newRoutine.active,
        order: maxOrder + 1,
        weekdays: newRoutine.weekdays,
      };
      return { ...s, routines: [...s.routines, routine] };
    });

    setNewRoutine((r) => ({ ...r, title: "", note: "" }));
    setTab("check");
  };

  const deleteRoutine = (routineId) => {
    if (!confirm("이 루틴을 삭제할까요?")) return;
    setState((s) => ({
      ...s,
      routines: s.routines.filter((r) => r.id !== routineId),
    }));
  };

  const editRoutine = (routineId) => {
    const r = state.routines.find((x) => x.id === routineId);
    if (!r) return;

    const title = prompt("루틴 이름", r.title);
    if (title == null) return;

    const note = prompt("메모(선택)", r.note ?? "");
    if (note == null) return;

    setState((s) => ({
      ...s,
      routines: s.routines.map((rr) => (rr.id === routineId ? { ...rr, title: title.trim() || rr.title, note: note } : rr)),
    }));
  };

  const toggleRoutineActive = (routineId) => {
    setState((s) => ({
      ...s,
      routines: s.routines.map((r) => (r.id === routineId ? { ...r, active: !r.active } : r)),
    }));
  };

  const setRoutineWeekdays = (routineId, weekdays) => {
    setState((s) => ({
      ...s,
      routines: s.routines.map((r) => (r.id === routineId ? { ...r, weekdays } : r)),
    }));
  };

  const setRoutineGroup = (routineId, groupId) => {
    setState((s) => ({
      ...s,
      routines: s.routines.map((r) => (r.id === routineId ? { ...r, groupId } : r)),
    }));
  };

  // ---------- UI ----------
  return (
    <div className="min-h-screen bg-white text-black">
      <div className="mx-auto w-full max-w-md px-4 pb-24 pt-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-2xl font-bold">갓생 루틴</div>
            <div className="text-sm text-muted-foreground">체크 · 목록 · 통계 · 추가</div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={exportCSV} title="CSV 내보내기">
              <Download className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon" onClick={exportJSON} title="JSON 백업">
              <Upload className="h-4 w-4" />
            </Button>
            <input
              ref={importFileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportFile(f);
                e.target.value = "";
              }}
            />
            <Button variant="outline" size="icon" onClick={onImportClick} title="JSON 가져오기">
              <Calendar className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="mt-4">
          <Tabs value={state.ui.tab} onValueChange={setTab}>
            <TabsList className="grid w-full grid-cols-4 rounded-2xl">
              <TabsTrigger value="check" className="rounded-2xl">체크</TabsTrigger>
              <TabsTrigger value="list" className="rounded-2xl">목록</TabsTrigger>
              <TabsTrigger value="stats" className="rounded-2xl">통계</TabsTrigger>
              <TabsTrigger value="add" className="rounded-2xl">추가</TabsTrigger>
            </TabsList>

            {/* 1) 갓생 루틴 체크 */}
            <TabsContent value="check" className="mt-4">
              <Card className="rounded-2xl shadow-sm">
                <CardHeader className="pb-3">
                  <SectionTitle
                    icon={ListChecks}
                    title="갓생 루틴 체크"
                    right={<Pill>{progress.done}/{progress.total} · {progress.pct}%</Pill>}
                  />
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-2xl border bg-white p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <Calendar className="h-4 w-4" />
                        <span>날짜</span>
                      </div>
                      <Input
                        type="date"
                        value={selectedDateISO}
                        onChange={(e) => setSelectedDateISO(e.target.value)}
                        className="w-[160px] rounded-2xl"
                      />
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {selectedDateISO} · {weekdayLabels[selectedDow]}요일
                    </div>
                  </div>

                  <div className="space-y-3">
                    {groupsSorted.map((g, gi) => {
                      const list = (routinesByGroup.get(g.id) ?? []).filter(
                        (r) => r.active && r.weekdays?.includes(selectedDow)
                      );
                      if (list.length === 0) return null;

                      const done = list.filter((r) => checksForDate[r.id]).length;
                      return (
                        <motion.div
                          key={g.id}
                          layout
                          className="rounded-2xl border bg-white shadow-sm"
                          draggable
                          onDragStart={() => onDragStartGroup(g.id, gi)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => onDropGroup(gi)}
                        >
                          <div className="flex items-center justify-between px-3 py-3">
                            <button
                              type="button"
                              onClick={() => toggleGroupCollapsed(g.id)}
                              className="flex flex-1 items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-2">
                                <ChevronDown
                                  className={`h-4 w-4 transition ${g.collapsed ? "-rotate-90" : "rotate-0"}`}
                                />
                                <div className="font-semibold">{g.name}</div>
                              </div>
                              <div className="flex items-center gap-2">
                                <Badge variant="secondary" className="rounded-full">
                                  {done}/{list.length}
                                </Badge>
                              </div>
                            </button>
                            <div className="ml-2">
                              <DragHandle />
                            </div>
                          </div>

                          <AnimatePresence initial={false}>
                            {!g.collapsed && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                className="overflow-hidden"
                              >
                                <div className="px-3 pb-3 space-y-2">
                                  {list
                                    .sort((a, b) => a.order - b.order)
                                    .map((r, ri) => {
                                      const checked = !!checksForDate[r.id];
                                      return (
                                        <div
                                          key={r.id}
                                          className="flex items-center gap-3 rounded-2xl border p-3"
                                          draggable
                                          onDragStart={() => onDragStartRoutine(r.id, g.id, ri)}
                                          onDragOver={(e) => e.preventDefault()}
                                          onDrop={() => onDropRoutine(g.id, ri)}
                                        >
                                          <button
                                            type="button"
                                            onClick={() => toggleCheck(r.id)}
                                            className="flex items-center gap-3 flex-1"
                                          >
                                            {checked ? (
                                              <CheckCircle2 className="h-6 w-6" />
                                            ) : (
                                              <Circle className="h-6 w-6 text-muted-foreground" />
                                            )}
                                            <div className="text-left">
                                              <div className="font-medium">{r.title}</div>
                                              {r.note ? (
                                                <div className="text-xs text-muted-foreground">{r.note}</div>
                                              ) : null}
                                            </div>
                                          </button>
                                          <DragHandle />
                                        </div>
                                      );
                                    })}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </motion.div>
                      );
                    })}

                    {progress.total === 0 && (
                      <div className="rounded-2xl border p-4 text-sm text-muted-foreground">
                        오늘({weekdayLabels[selectedDow]})에 체크할 루틴이 없습니다.\n
                        <div className="mt-2">루틴 추가 탭에서 요일을 지정해보세요!</div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <MiniStat label="현재 스트릭" value={`${stats.streak}일`} icon={Flame} />
                <MiniStat label="7일 평균" value={`${stats.completion7}%`} icon={BarChart3} />
              </div>
            </TabsContent>

            {/* 2) 루틴 목록 */}
            <TabsContent value="list" className="mt-4">
              <Card className="rounded-2xl shadow-sm">
                <CardHeader className="pb-3">
                  <SectionTitle icon={ListChecks} title="루틴 목록" />
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-2xl border p-3">
                    <div className="text-sm font-medium">그룹 추가</div>
                    <div className="mt-2 flex gap-2">
                      <Input
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                        placeholder="예: 운동 / 독서 / 업무"
                        className="rounded-2xl"
                      />
                      <Button onClick={addGroup} className="rounded-2xl">
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      그룹도 드래그로 순서 변경 가능합니다.
                    </div>
                  </div>

                  <div className="space-y-3">
                    {groupsSorted.map((g, gi) => {
                      const list = (routinesByGroup.get(g.id) ?? []).sort((a, b) => a.order - b.order);
                      return (
                        <div
                          key={g.id}
                          className="rounded-2xl border bg-white shadow-sm"
                          draggable
                          onDragStart={() => onDragStartGroup(g.id, gi)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => onDropGroup(gi)}
                        >
                          <div className="flex items-center justify-between px-3 py-3">
                            <div className="flex items-center gap-2">
                              <div className="font-semibold">{g.name}</div>
                              <Badge variant="secondary" className="rounded-full">
                                {list.length}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button
                                variant="outline"
                                size="icon"
                                className="rounded-2xl"
                                onClick={() => renameGroup(g.id)}
                                title="그룹 이름 변경"
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="outline"
                                size="icon"
                                className="rounded-2xl"
                                onClick={() => deleteGroup(g.id)}
                                title="그룹 삭제"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                              <DragHandle />
                            </div>
                          </div>

                          <div className="px-3 pb-3 space-y-2">
                            {list.map((r, ri) => (
                              <div
                                key={r.id}
                                className="rounded-2xl border p-3"
                                draggable
                                onDragStart={() => onDragStartRoutine(r.id, g.id, ri)}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={() => onDropRoutine(g.id, ri)}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <div className="font-medium truncate">{r.title}</div>
                                    {r.note ? (
                                      <div className="text-xs text-muted-foreground line-clamp-2">{r.note}</div>
                                    ) : null}
                                    <div className="mt-2 flex flex-wrap gap-2">
                                      <Pill>{r.active ? "활성" : "비활성"}</Pill>
                                      <Pill>
                                        요일: {(r.weekdays ?? []).map((d) => weekdayLabels[d]).join(" ")}
                                      </Pill>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <DragHandle />
                                  </div>
                                </div>

                                <Separator className="my-3" />

                                <div className="space-y-3">
                                  <div className="flex items-center justify-between">
                                    <Label className="text-sm">활성화</Label>
                                    <Switch checked={!!r.active} onCheckedChange={() => toggleRoutineActive(r.id)} />
                                  </div>

                                  <div className="space-y-2">
                                    <Label className="text-sm">요일 지정</Label>
                                    <WeekdayPicker
                                      value={r.weekdays ?? []}
                                      onChange={(days) => setRoutineWeekdays(r.id, days)}
                                    />
                                  </div>

                                  <div className="space-y-2">
                                    <Label className="text-sm">그룹 이동</Label>
                                    <Select value={r.groupId} onValueChange={(v) => setRoutineGroup(r.id, v)}>
                                      <SelectTrigger className="rounded-2xl">
                                        <SelectValue placeholder="그룹 선택" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {groupsSorted.map((gg) => (
                                          <SelectItem key={gg.id} value={gg.id}>
                                            {gg.name}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <Button variant="outline" className="rounded-2xl flex-1" onClick={() => editRoutine(r.id)}>
                                      <Pencil className="h-4 w-4 mr-2" />
                                      수정
                                    </Button>
                                    <Button variant="outline" className="rounded-2xl flex-1" onClick={() => deleteRoutine(r.id)}>
                                      <Trash2 className="h-4 w-4 mr-2" />
                                      삭제
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            ))}

                            {list.length === 0 && (
                              <div className="rounded-2xl border p-4 text-sm text-muted-foreground">
                                아직 이 그룹에 루틴이 없어요.
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {groupsSorted.length === 0 && (
                      <div className="rounded-2xl border p-4 text-sm text-muted-foreground">
                        그룹이 없습니다. 먼저 그룹을 추가해 주세요.
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* 3) 스트릭 & 통계 */}
            <TabsContent value="stats" className="mt-4">
              <Card className="rounded-2xl shadow-sm">
                <CardHeader className="pb-3">
                  <SectionTitle icon={BarChart3} title="스트릭 & 통계" />
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <MiniStat label="현재 스트릭" value={`${stats.streak}일`} icon={Flame} />
                    <MiniStat label="최고 스트릭" value={`${stats.best}일`} icon={Flame} />
                    <MiniStat label="7일 평균" value={`${stats.completion7}%`} icon={BarChart3} />
                    <MiniStat label="30일 평균" value={`${stats.completion30}%`} icon={BarChart3} />
                  </div>

                  <div className="rounded-2xl border p-3">
                    <div className="text-sm font-medium">백업 / 복구</div>
                    <div className="mt-2 flex gap-2">
                      <Button variant="outline" className="rounded-2xl flex-1" onClick={exportCSV}>
                        <Download className="h-4 w-4 mr-2" /> CSV(엑셀)
                      </Button>
                      <Button variant="outline" className="rounded-2xl flex-1" onClick={exportJSON}>
                        <Download className="h-4 w-4 mr-2" /> JSON
                      </Button>
                    </div>
                    <div className="mt-2">
                      <Button className="rounded-2xl w-full" onClick={onImportClick}>
                        <Upload className="h-4 w-4 mr-2" /> JSON 가져오기
                      </Button>
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">
                      CSV는 엑셀 확인용, JSON은 앱 데이터 복구용입니다.
                    </div>
                  </div>

                  <div className="rounded-2xl border p-3">
                    <div className="text-sm font-medium">데이터 초기화</div>
                    <div className="mt-2">
                      <Button
                        variant="destructive"
                        className="rounded-2xl w-full"
                        onClick={() => {
                          if (!confirm("정말 초기화할까요? 모든 기록이 삭제됩니다.")) return;
                          setState(makeDefaultState());
                        }}
                      >
                        초기화
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* 4) 루틴 추가 */}
            <TabsContent value="add" className="mt-4">
              <Card className="rounded-2xl shadow-sm">
                <CardHeader className="pb-3">
                  <SectionTitle icon={Plus} title="루틴 추가" />
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>루틴 이름</Label>
                    <Input
                      value={newRoutine.title}
                      onChange={(e) => setNewRoutine((r) => ({ ...r, title: e.target.value }))}
                      placeholder="예: 영어 단어 10개"
                      className="rounded-2xl"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>메모(선택)</Label>
                    <Textarea
                      value={newRoutine.note}
                      onChange={(e) => setNewRoutine((r) => ({ ...r, note: e.target.value }))}
                      placeholder="예: 점심 먹고 10분 / 22시 전에"
                      className="rounded-2xl"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>그룹</Label>
                    <Select
                      value={newRoutine.groupId}
                      onValueChange={(v) => setNewRoutine((r) => ({ ...r, groupId: v }))}
                    >
                      <SelectTrigger className="rounded-2xl">
                        <SelectValue placeholder="그룹 선택" />
                      </SelectTrigger>
                      <SelectContent>
                        {groupsSorted.map((g) => (
                          <SelectItem key={g.id} value={g.id}>
                            {g.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>요일 지정</Label>
                    <WeekdayPicker
                      value={newRoutine.weekdays}
                      onChange={(days) => setNewRoutine((r) => ({ ...r, weekdays: days }))}
                    />
                    <div className="text-xs text-muted-foreground">
                      네! 요일별로 루틴을 지정할 수 있어요. 선택한 요일에만 체크 화면에 표시됩니다.
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-2xl border p-3">
                    <div>
                      <div className="text-sm font-medium">활성화</div>
                      <div className="text-xs text-muted-foreground">비활성화하면 체크 목록에서 숨겨져요</div>
                    </div>
                    <Switch
                      checked={!!newRoutine.active}
                      onCheckedChange={(v) => setNewRoutine((r) => ({ ...r, active: !!v }))}
                    />
                  </div>

                  <Button className="w-full rounded-2xl" onClick={addRoutine}>
                    <Plus className="h-4 w-4 mr-2" />
                    루틴 추가
                  </Button>

                  <div className="rounded-2xl border p-3 text-xs text-muted-foreground">
                    팁: 루틴/그룹은 <b>드래그</b>로 순서를 바꿀 수 있어요.
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        <div className="fixed bottom-0 left-0 right-0 bg-white/90 backdrop-blur border-t">
          <div className="mx-auto max-w-md px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="text-xs text-muted-foreground">오늘도 갓생 🔥</div>
              <div className="text-xs text-muted-foreground">로컬 저장 · 오프라인 OK</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
