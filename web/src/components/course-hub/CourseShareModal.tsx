import {
  RiCheckLine,
  RiExternalLinkLine,
  RiFileCopyLine,
  RiGlobalLine,
  RiLockLine,
  RiRefreshLine,
  RiShieldCheckLine,
} from "@remixicon/react";
import { useEffect, useState } from "react";

import { Button } from "@/components/base/buttons/button";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { Switch } from "@/components/base/switch/switch";
import { buildPublicShareUrl } from "@/components/course-hub/resource-meta";
import { studyApi } from "@/lib/api";
import type { CourseListItem, CourseShareDto } from "@/lib/types";

interface CourseShareModalProps {
  course: CourseListItem | null;
  share: CourseShareDto | null;
  onClose: () => void;
  onUpdated: (next: CourseShareDto) => Promise<void> | void;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

export function CourseShareModal({
  course,
  share,
  onClose,
  onUpdated,
  onToast,
}: CourseShareModalProps) {
  const [enabled, setEnabled] = useState(false);
  const [showResources, setShowResources] = useState(true);
  const [showSessions, setShowSessions] = useState(true);
  const [showTasks, setShowTasks] = useState(true);
  const [customNote, setCustomNote] = useState("");
  const [currentShare, setCurrentShare] = useState<CourseShareDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!course) return;
    setCurrentShare(share);
    setEnabled(share?.enabled ?? false);
    setShowResources(share?.show_resources ?? true);
    setShowSessions(share?.show_sessions ?? true);
    setShowTasks(share?.show_tasks ?? true);
    setCustomNote(share?.custom_note ?? "");
    setCopied(false);
  }, [course, share]);

  const shareUrl = currentShare?.share_token
    ? buildPublicShareUrl(currentShare.share_token)
    : "";

  const persistShare = async (
    overrides: Partial<{
      enabled: boolean;
      show_resources: boolean;
      show_sessions: boolean;
      show_tasks: boolean;
      custom_note: string | null;
      regenerate_token: boolean;
    }> = {},
    successMessage?: string,
  ) => {
    if (!course || saving) return;
    setSaving(true);
    try {
      const res = await studyApi.updateCourseShare(course.code, {
        enabled: overrides.enabled ?? enabled,
        show_resources: overrides.show_resources ?? showResources,
        show_sessions: overrides.show_sessions ?? showSessions,
        show_tasks: overrides.show_tasks ?? showTasks,
        custom_note:
          overrides.custom_note !== undefined
            ? overrides.custom_note
            : customNote.trim() || null,
        regenerate_token: overrides.regenerate_token ?? false,
      });
      setCurrentShare(res.share);
      setEnabled(res.share.enabled);
      setShowResources(res.share.show_resources);
      setShowSessions(res.share.show_sessions);
      setShowTasks(res.share.show_tasks);
      setCustomNote(res.share.custom_note ?? "");
      await onUpdated(res.share);
      if (successMessage) {
        onToast(successMessage, "success");
      }
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "อัปเดตการแชร์รายวิชาไม่สำเร็จ",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = (next: boolean) => {
    setEnabled(next);
    void persistShare(
      { enabled: next },
      next
        ? `เปิดแชร์สาธารณะวิชา ${course?.code ?? ""} แล้ว`
        : `ปิดลิงก์แชร์วิชา ${course?.code ?? ""} แล้ว`,
    );
  };

  const handleCopyUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onToast("คัดลอกลิงก์แชร์สาธารณะแล้ว — ส่งให้เพื่อนเปิดดูได้ทันที", "success");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast("ไม่สามารถคัดลอกลิงก์ได้", "error");
    }
  };

  const handleRegenerateToken = () => {
    if (
      !window.confirm(
        "สร้างลิงก์แชร์ใหม่หรือไม่? ลิงก์เดิมที่เคยส่งออกไปจะไม่สามารถเปิดดูได้อีก",
      )
    ) {
      return;
    }
    void persistShare(
      { enabled: true, regenerate_token: true },
      "สุ่มลิงก์แชร์ใหม่เรียบร้อย (ลิงก์เดิมถูกยกเลิกแล้ว)",
    );
  };

  return (
    <Modal
      isOpen={Boolean(course)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isDismissable
      size="lg"
    >
      {course ? (
        <>
          <ModalHeader
            icon={enabled ? RiGlobalLine : RiLockLine}
            title={`แชร์รายวิชา ${course.code}`}
            description={`${course.name} · ทุกคนที่มีลิงก์สามารถเปิดดูได้โดยไม่ต้องล็อกอิน`}
          />

          <ModalBody className="space-y-4 py-4">
            {/* Master Public Sharing Toggle */}
            <div
              className="flex items-center justify-between gap-4 rounded-2xl p-4"
              style={{
                background: enabled ? "var(--success-soft)" : "var(--bg-inset)",
                border: `1px solid ${enabled ? "var(--success)" : "var(--border-outer)"}`,
              }}
            >
              <div className="min-w-0">
                <div className="text-sm font-bold">
                  เปิดแชร์สาธารณะ (ไม่ต้องล็อกอิน)
                </div>
                <p
                  className="mt-0.5 text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {enabled
                    ? "ลิงก์ใช้งานได้ทันที ผู้เข้าชมดูได้แบบอ่านอย่างเดียว (Read-only)"
                    : "ปิดอยู่ — มีเพียงคุณเท่านั้นที่เห็นข้อมูลรายวิชานี้"}
                </p>
              </div>
              <Switch
                isSelected={enabled}
                isDisabled={saving}
                onChange={handleToggleEnabled}
                aria-label="เปิดแชร์สาธารณะ"
              />
            </div>

            {/* Active Share URL Bar */}
            {enabled && shareUrl ? (
              <div className="space-y-2">
                <div
                  className="text-xs font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  ลิงก์แชร์สาธารณะ
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="mac-input min-w-0 flex-1 px-3 py-2 font-mono text-xs"
                  />
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      variant="primary"
                      size="small"
                      leadingIcon={copied ? RiCheckLine : RiFileCopyLine}
                      onClick={() => void handleCopyUrl()}
                    >
                      {copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
                    </Button>
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mac-btn-glass inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
                      title="เปิดดูหน้าแชร์ในแท็บใหม่"
                    >
                      <RiExternalLinkLine className="h-3.5 w-3.5" />
                      <span>เปิดดู</span>
                    </a>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleRegenerateToken}
                      className="mac-btn-glass inline-flex h-8.5 w-8.5 items-center justify-center rounded-xl"
                      title="สุ่มลิงก์ใหม่ (ยกเลิกลิงก์เก่า)"
                      aria-label="สุ่มลิงก์แชร์ใหม่"
                    >
                      <RiRefreshLine className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Visibility Controls */}
            <div
              className="divide-y rounded-2xl border"
              style={{
                background: "var(--bg-inset)",
                borderColor: "var(--border-outer)",
              }}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="text-xs font-semibold">
                    แสดงไฟล์เอกสารจาก Google Drive & LMS
                  </div>
                  <div
                    className="text-[11px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    สไลด์ ชีทเรียน วิดีโอบันทึกการสอน และลิงก์โฟลเดอร์ Drive
                  </div>
                </div>
                <Switch
                  size="sm"
                  isSelected={showResources}
                  isDisabled={saving}
                  onChange={setShowResources}
                  aria-label="แสดงไฟล์เอกสาร"
                />
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="text-xs font-semibold">
                    แสดงตารางคาบเรียนทั้งหมด
                  </div>
                  <div
                    className="text-[11px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    หัวข้อในแต่ละคาบ วันที่ เวลา และสถานะงด/อ่านเอง
                  </div>
                </div>
                <Switch
                  size="sm"
                  isSelected={showSessions}
                  isDisabled={saving}
                  onChange={setShowSessions}
                  aria-label="แสดงตารางคาบเรียน"
                />
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="text-xs font-semibold">
                    แสดงงาน ควิซ และตารางสอบ
                  </div>
                  <div
                    className="text-[11px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    กำหนดส่งและน้ำหนักคะแนน (ซ่อนรายการเตือนส่วนตัวอัตโนมัติ)
                  </div>
                </div>
                <Switch
                  size="sm"
                  isSelected={showTasks}
                  isDisabled={saving}
                  onChange={setShowTasks}
                  aria-label="แสดงงานและตารางสอบ"
                />
              </div>
            </div>

            {/* Custom Note to Visitors */}
            <div className="space-y-1.5">
              <label
                htmlFor="course-share-note"
                className="block text-xs font-semibold"
                style={{ color: "var(--text-secondary)" }}
              >
                ข้อความถึงเพื่อน / ผู้เข้าชม (ไม่บังคับ)
              </label>
              <textarea
                id="course-share-note"
                rows={2}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="เช่น รวมชีท Handout และวิดีโอบันทึกการสอนวิชา 261306 เทอม 2/2569 จัดหมวดหมู่ไว้ให้ครบแล้ว"
                className="mac-input w-full resize-none px-3 py-2 text-xs leading-relaxed"
              />
            </div>

            {/* Privacy Assurance */}
            <div
              className="flex items-start gap-2.5 rounded-2xl px-3.5 py-2.5 text-[11.5px] leading-relaxed"
              style={{
                background: "var(--accent-soft)",
                color: "var(--text-secondary)",
              }}
            >
              <RiShieldCheckLine
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <div>
                <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                  ปกป้องข้อมูลส่วนตัวอัตโนมัติ:
                </span>{" "}
                พาธไฟล์ในเครื่อง (MINE Book), อีเมลอาจารย์ และแจ้งเตือนส่วนตัว
                (Reminders) จะถูกกรองออกจากหน้าแชร์สาธารณะเสมอ และผู้เข้าชมไม่สามารถแก้ไขข้อมูลของคุณได้
              </div>
            </div>
          </ModalBody>

          <ModalFooter>
            <Button variant="secondary" size="small" onClick={onClose}>
              ปิด
            </Button>
            <Button
              variant="primary"
              size="small"
              disabled={saving}
              onClick={() =>
                void persistShare({}, "บันทึกการตั้งค่าการแชร์เรียบร้อย")
              }
            >
              {saving ? "กำลังบันทึก…" : "บันทึกการตั้งค่า"}
            </Button>
          </ModalFooter>
        </>
      ) : null}
    </Modal>
  );
}
