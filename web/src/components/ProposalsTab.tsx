import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Cancel01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useMemo, useState } from "react";

import {
  GlassBadge,
  GlassButton,
  GlassCard,
  GlassTabs,
} from "@/components/liquid-glass";
import { GlassInput } from "@/components/liquid-glass/glass-input";
import { toast } from "@/components/liquid-glass/glass-toast";
import { studyApi } from "@/lib/api";
import { courseBadgeStyle } from "@/lib/format";
import type { ProposalSummaryItem, ProposalsResponse } from "@/lib/types";

interface ProposalsTabProps {
  data: ProposalsResponse | null;
  onRefresh: () => Promise<void>;
}

export function ProposalsTab({ data, onRefresh }: ProposalsTabProps) {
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
    return (
      <div className="rounded-[28px] border border-white/40 bg-white/50 p-6 text-sm opacity-70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/50">
        กำลังโหลดคิวอนุมัติ Proposal…
      </div>
    );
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
      toast.success(
        res.status === "applied"
          ? "อนุมัติและอัปเดตฐานข้อมูลแล้ว"
          : "ปฏิเสธ Proposal เรียบร้อย",
        { description: proposal.source_ref },
      );
      await onRefresh();
    } catch (err) {
      toast.error("ดำเนินการไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl dark:text-white">
          คิวอนุมัติ Proposal
        </h1>
        <p className="mt-0.5 text-sm font-medium text-neutral-700/85 dark:text-white/70">
          ตรวจสอบ Diff แบบ Human-in-the-Loop ก่อนเขียนลงฐานข้อมูลหลักเสมอ
        </p>
      </div>

      <div>
        <GlassTabs
          aria-label="แท็บคิวอนุมัติ"
          size="md"
          value={subTab}
          onValueChange={(v) => {
            if (v === "pending" || v === "history") setSubTab(v);
          }}
          options={[
            { value: "pending", label: `รออนุมัติ (${pendingRows.length})` },
            { value: "history", label: `ประวัติ (${historyRows.length})` },
          ]}
        />
      </div>

      {visibleRows.length === 0 ? (
        <GlassCard className="rounded-[28px] p-6">
          <p className="text-sm font-semibold">ไม่มีรายการในแท็บนี้</p>
          <p className="mt-1 text-xs opacity-70">
            เมื่อ AI ส่งข้อมูล Syllabus หรือตารางใหม่ผ่าน MCP{" "}
            <code className="font-mono">propose_ingest</code>{" "}
            รายการจะมาแสดงให้คุณตรวจสอบที่นี่ก่อนเขียนลงฐานข้อมูลจริง
          </p>
        </GlassCard>
      ) : (
        <div className="flex flex-col gap-4">
          {visibleRows.map((p) => {
            const isPending = p.status === "pending";
            const diff = p.diff_summary;
            const badgeStyle = courseBadgeStyle(p.course_code);

            return (
              <article
                key={p.id}
                className="flex flex-col gap-3.5 rounded-[28px] border border-white/45 bg-white/60 p-5 backdrop-blur-xl dark:border-white/12 dark:bg-neutral-900/55"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold">{p.id}</span>
                    {p.course_code ? (
                      <GlassBadge
                        className={`w-[68px] ${badgeStyle.bg}`}
                        dotColor={badgeStyle.dot}
                        speed={0.25}
                      >
                        {p.course_code}
                      </GlassBadge>
                    ) : null}
                    <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-200">
                      {p.source_kind}
                    </span>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                      p.status === "pending"
                        ? "bg-amber-500/20 text-amber-800 dark:text-amber-200"
                        : p.status === "applied"
                          ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-200"
                          : "bg-rose-500/20 text-rose-700 dark:text-rose-200"
                    }`}
                  >
                    {p.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs opacity-75">
                  <span className="font-medium">{p.source_ref}</span>
                  <span className="font-mono tabular-nums">{p.created_at}</span>
                </div>

                {diff && diff.counts.protected_done_status > 0 ? (
                  <div className="flex items-start gap-2 rounded-2xl bg-amber-500/15 px-3.5 py-2.5 text-xs font-medium text-amber-900 ring-1 ring-amber-500/25 dark:text-amber-100">
                    <HugeiconsIcon
                      icon={Alert02Icon}
                      className="mt-0.5 size-4 shrink-0"
                    />
                    <span>
                      <strong>protected_done_status:</strong> พบ{" "}
                      {diff.counts.protected_done_status} งานที่เสร็จแล้ว (done)
                      ระบบจะคงสถานะเดิมไว้ไม่ย้อนกลับเป็น todo
                    </span>
                  </div>
                ) : null}

                {diff && diff.entries.length > 0 ? (
                  <div className="overflow-x-auto rounded-2xl border border-black/[0.07] bg-white/50 dark:border-white/[0.08] dark:bg-black/25">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-black/[0.07] opacity-70 dark:border-white/[0.08]">
                          <th className="px-3 py-2 font-semibold">การเปลี่ยน</th>
                          <th className="px-3 py-2 font-semibold">รายการ</th>
                          <th className="px-3 py-2 font-semibold">
                            รายละเอียด (before → after)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                        {diff.entries.map((entry, idx) => (
                          <tr key={`${entry.entity_type}-${entry.entity_id}-${idx}`}>
                            <td className="px-3 py-2.5 align-top">
                              <span
                                className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  entry.operation === "create"
                                    ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-200"
                                    : entry.operation === "update"
                                      ? "bg-sky-500/20 text-sky-700 dark:text-sky-200"
                                      : "bg-current/10 opacity-70"
                                }`}
                              >
                                {entry.operation}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              <div className="font-mono text-[11px] opacity-70">
                                {entry.entity_type}:{entry.entity_id}
                              </div>
                              <div className="font-semibold">{entry.label}</div>
                              {entry.flags.includes("protected_done_status") ? (
                                <span className="mt-1 inline-block rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                                  protected_done_status
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-2.5 align-top">
                              {entry.changes.length === 0 ? (
                                <span className="opacity-65">
                                  {entry.operation === "create"
                                    ? "รายการใหม่"
                                    : "ไม่มีฟิลด์เปลี่ยน"}
                                </span>
                              ) : (
                                <div className="flex flex-col gap-1">
                                  {entry.changes.map((c) => (
                                    <div key={c.field}>
                                      <span className="font-mono opacity-80">
                                        {c.field}
                                      </span>
                                      :{" "}
                                      <span className="line-through opacity-55">
                                        {String(c.before ?? "null")}
                                      </span>{" "}
                                      →{" "}
                                      <strong className="font-semibold">
                                        {String(c.after ?? "null")}
                                      </strong>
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
                  <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
                    <GlassInput
                      size="md"
                      aria-label="หมายเหตุการอนุมัติ"
                      placeholder="หมายเหตุสั้นๆ (ไม่บังคับ)"
                      clearLabel="ล้างหมายเหตุ"
                      value={notesById[p.id] ?? ""}
                      onValueChange={(next) =>
                        setNotesById((prev) => ({ ...prev, [p.id]: next }))
                      }
                      className="w-full sm:flex-1"
                    />
                    <div className="flex items-center gap-2">
                      <GlassButton
                        size="md"
                        disabled={busyId === p.id}
                        material="tinted"
                        className="bg-rose-600 text-white"
                        icon={<HugeiconsIcon icon={Cancel01Icon} />}
                        iconPosition="start"
                        onClick={() => void handleReview(p, "reject")}
                      >
                        Reject
                      </GlassButton>
                      <GlassButton
                        size="md"
                        disabled={busyId === p.id}
                        material="tinted"
                        className="bg-emerald-600 text-white"
                        icon={<HugeiconsIcon icon={Tick02Icon} />}
                        iconPosition="start"
                        onClick={() => void handleReview(p, "approve")}
                      >
                        Approve &amp; Apply
                      </GlassButton>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3 text-xs opacity-70">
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
}
