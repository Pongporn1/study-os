import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { memo, useMemo, useState } from "react";

import { studyApi } from "@/lib/api";
import type { ProposalSummaryItem, ProposalsResponse } from "@/lib/types";

interface ProposalsTabProps {
  data: ProposalsResponse | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const ProposalsTab = memo(function ProposalsTab({ data, onRefresh, onToast }: ProposalsTabProps) {
  const [subTab, setSubTab] = useState<"pending" | "history">("pending");
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const { pendingRows, historyRows } = useMemo(() => {
    const all = data?.proposals ?? [];
    return {
      pendingRows: all.filter((p) => p.status === "pending"),
      historyRows: all.filter((p) => p.status !== "pending"),
    };
  }, [data]);

  if (!data) {
    return <div className="mac-card h-40 animate-pulse p-6" />;
  }

  const visibleRows = subTab === "pending" ? pendingRows : historyRows;

  const handleReview = async (
    proposal: ProposalSummaryItem,
    action: "approve" | "reject",
  ) => {
    setBusyId(proposal.id);
    try {
      const note = notesById[proposal.id]?.trim();
      const res = await studyApi.reviewProposal(proposal.id, action, note);
      onToast(
        res.status === "applied"
          ? "อนุมัติและอัปเดตฐานข้อมูลเรียบร้อย"
          : "ปฏิเสธรายการเรียบร้อย",
      );
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {historyRows.length > 0 || pendingRows.length > 0 ? (
        <div
          className="inline-flex gap-1 rounded-full p-1"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {(
            [
              ["pending", `รออนุมัติ (${pendingRows.length})`],
              ["history", `ประวัติ (${historyRows.length})`],
            ] as const
          ).map(([val, label]) => {
            const active = subTab === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => setSubTab(val)}
                className="cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition"
                style={{
                  background: active ? "var(--lens-bg)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  boxShadow: active ? "var(--lens-shadow)" : "none",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}

      {visibleRows.length === 0 ? (
        <div className="mac-card p-8 text-center">
          <div
            className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{ background: "var(--success-soft)", color: "var(--success)" }}
          >
            <HugeiconsIcon icon={CheckmarkCircle02Icon} className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold">ไม่มีรายการรออนุมัติ</h3>
          <p
            className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed"
            style={{ color: "var(--text-secondary)" }}
          >
            รายการอัปเดตจาก Syllabus หรือ Google Drive ที่ส่งเข้ามาผ่าน MCP
            จะแสดงที่นี่เพื่อให้ตรวจสอบและอนุมัติก่อนบันทึกลงตารางจริง
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleRows.map((p) => {
            const isPending = p.status === "pending";
            const diff = p.diff_summary;

            return (
              <article key={p.id} className="mac-card space-y-3.5 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold">{p.id}</span>
                    {p.course_code ? (
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          background: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        {p.course_code}
                      </span>
                    ) : null}
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                      style={{
                        background: "var(--bg-inset)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {p.source_kind}
                    </span>
                  </div>

                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase"
                    style={{
                      background:
                        p.status === "pending"
                          ? "var(--warning-soft)"
                          : p.status === "applied"
                            ? "var(--success-soft)"
                            : "var(--danger-soft)",
                      color:
                        p.status === "pending"
                          ? "var(--warning)"
                          : p.status === "applied"
                            ? "var(--success)"
                            : "var(--danger)",
                    }}
                  >
                    {p.status}
                  </span>
                </div>

                <div
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span className="font-medium">{p.source_ref}</span>
                  <span className="font-mono tabular-nums">{p.created_at}</span>
                </div>

                {diff && diff.counts.protected_done_status > 0 ? (
                  <div
                    className="flex items-start gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-medium"
                    style={{
                      background: "var(--warning-soft)",
                      color: "var(--warning)",
                    }}
                  >
                    <HugeiconsIcon
                      icon={Alert02Icon}
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <span>
                      <strong>protected_done_status:</strong> พบ{" "}
                      {diff.counts.protected_done_status} งานที่เสร็จแล้ว (done)
                      ระบบจะไม่ย้อนกลับเป็น todo
                    </span>
                  </div>
                ) : null}

                {diff && diff.entries.length > 0 ? (
                  <div
                    className="overflow-x-auto rounded-2xl"
                    style={{
                      background: "var(--bg-inset)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr
                          className="border-b"
                          style={{
                            borderColor: "var(--border-outer)",
                            color: "var(--text-tertiary)",
                          }}
                        >
                          <th className="px-3 py-2 font-semibold">การเปลี่ยน</th>
                          <th className="px-3 py-2 font-semibold">รายการ</th>
                          <th className="px-3 py-2 font-semibold">
                            before → after
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {diff.entries.map((entry, idx) => (
                          <tr
                            key={`${entry.entity_type}-${entry.entity_id}-${idx}`}
                            className="border-t"
                            style={{ borderColor: "var(--border-outer)" }}
                          >
                            <td className="px-3 py-2.5 align-top">
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                                style={{
                                  background:
                                    entry.operation === "create"
                                      ? "var(--success-soft)"
                                      : entry.operation === "update"
                                        ? "var(--accent-soft)"
                                        : "var(--bg-card)",
                                  color:
                                    entry.operation === "create"
                                      ? "var(--success)"
                                      : entry.operation === "update"
                                        ? "var(--accent)"
                                        : "var(--text-secondary)",
                                }}
                              >
                                {entry.operation}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              <div
                                className="font-mono text-[11px]"
                                style={{ color: "var(--text-tertiary)" }}
                              >
                                {entry.entity_type}:{entry.entity_id}
                              </div>
                              <div className="font-semibold">{entry.label}</div>
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              {entry.changes.length === 0 ? (
                                <span style={{ color: "var(--text-tertiary)" }}>
                                  {entry.operation === "create"
                                    ? "รายการใหม่"
                                    : "ไม่มีฟิลด์เปลี่ยน"}
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  {entry.changes.map((c) => (
                                    <div key={c.field}>
                                      <span className="font-mono">{c.field}</span>:{" "}
                                      <span
                                        className="line-through"
                                        style={{ color: "var(--text-tertiary)" }}
                                      >
                                        {String(c.before ?? "null")}
                                      </span>{" "}
                                      → <strong>{String(c.after ?? "null")}</strong>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {isPending ? (
                  <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={notesById[p.id] ?? ""}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      placeholder="หมายเหตุสั้นๆ (ไม่บังคับ)"
                      className="mac-input flex-1 px-3.5 py-2 text-xs"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleReview(p, "reject")}
                        className="mac-btn-glass flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
                        style={{ color: "var(--danger)" }}
                      >
                        <HugeiconsIcon icon={Cancel01Icon} className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleReview(p, "approve")}
                        className="mac-btn-primary flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
                      >
                        <HugeiconsIcon icon={Tick02Icon} className="h-3.5 w-3.5" />
                        <span>Approve &amp; Apply</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="flex flex-wrap items-center gap-3 text-xs"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    <span>ตัดสินใจเมื่อ: {p.decided_at ?? "-"}</span>
                    {p.decision_note ? <span>โน้ต: {p.decision_note}</span> : null}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
});
