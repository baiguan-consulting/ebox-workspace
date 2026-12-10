import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, FileUser, Users } from "lucide-react";
import { useWorkspace } from "./context";
import { KnowledgeFilePanel } from "./KnowledgePanel";
import { EmployeeMaterialsPanel } from "./EmployeeMaterialsPanel";
import { useKnowledge } from "./KnowledgeContext";
import { useEmployeeMaterials } from "./EmployeeMaterialContext";
import {
  canChooseIntake,
  changeIntake,
  type IntakePurpose,
} from "./fileIntake";
import {
  resolveKnowledgeSourceTarget,
  type KnowledgeSourceTarget,
} from "./knowledgeSourceNavigation";
import { UnifiedIntake } from "./UnifiedIntake";
import {
  createIntakeDelivery,
  type IntakeDelivery,
  type IntakeReceipt,
} from "./intakeDelivery";

export function FileIntakeChooser({
  selected,
  busy,
  note,
  onSelect,
  onBack,
}: {
  selected: IntakePurpose | null;
  busy: boolean;
  note: boolean;
  onSelect: (purpose: IntakePurpose) => void;
  onBack: () => void;
}) {
  const { role, t } = useWorkspace();
  const cards = [
    {
      id: "knowledge" as const,
      icon: BookOpen,
      title: t("公司知识资料", "Tài liệu tri thức công ty"),
      description: t(
        "企业介绍、福利、班车安排等共享内容。保存原资料后，另建草稿、复核发布。",
        "Giới thiệu công ty, phúc lợi, lịch xe. Lưu nguồn rồi lập nháp, kiểm tra và đăng riêng.",
      ),
      format: t("TXT / MD / CSV · 知识表格", "TXT / MD / CSV · Bảng tri thức"),
      access: t("管理层、HR 可维护", "Quản lý, HR được duy trì"),
    },
    {
      id: "employee" as const,
      icon: FileUser,
      title: t("员工个人材料", "Tài liệu cá nhân nhân viên"),
      description: t(
        "简历、合同、入职档案。HR 先选已有员工，核对归属与字段后归档，不进共享知识库。",
        "CV, hợp đồng, hồ sơ nhận việc. HR chọn nhân viên có sẵn, kiểm tra chủ sở hữu và trường dữ liệu trước khi lưu; không vào tri thức chung.",
      ),
      format: t(
        "TXT / MD / CSV · 单人标签字段",
        "TXT / MD / CSV · Trường có nhãn, một người",
      ),
      access: t("仅 HR 可在此归档", "Chỉ HR được lưu tại đây"),
    },
    {
      id: "roster" as const,
      icon: Users,
      title: t("员工名单 CSV", "CSV danh sách nhân viên"),
      description: t(
        "多人员工名单走原导入审核台：映射、逐行核对、保存进度，再按原规则入库。",
        "Danh sách nhiều người dùng luồng nhập cũ: ánh xạ, kiểm tra từng dòng, lưu tiến độ rồi nhập theo quy tắc hiện có.",
      ),
      format: t("CSV · 多人员工名单", "CSV · Danh sách nhiều nhân viên"),
      access: t("仅 HR 可导入", "Chỉ HR được nhập"),
    },
  ];
  return (
    <>
      <div className="fi-heading">
        <div>
          <span className="fi-eyebrow">FILE INTAKE</span>
          <h2>{t("先选用途，再上传", "Chọn mục đích trước khi tải lên")}</h2>
        </div>
        {selected && (
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={onBack}
          >
            {t("收起当前用途", "Thu gọn mục đích hiện tại")}
          </button>
        )}
      </div>
      <p className="fi-intro">
        {t(
          "同为 CSV，用途也不同。这里不接收文件，不根据文件名或内容自动分发；请先进入对应流程。",
          "Cùng là CSV nhưng mục đích khác nhau. Khu vực này không nhận tệp, không tự phân luồng theo tên hay nội dung; hãy chọn luồng trước.",
        )}
      </p>
      <div
        className="fi-grid"
        role="group"
        aria-label={t("资料用途", "Mục đích tài liệu")}
      >
        {cards.map(
          ({ id, icon: Icon, title, description, format, access }, index) => {
            const allowed = canChooseIntake(role, id);
            return (
              <button
                key={id}
                type="button"
                className="fi-card"
                aria-pressed={selected === id}
                disabled={busy || !allowed}
                onClick={() => onSelect(id)}
              >
                <span className="fi-card-top">
                  <Icon size={21} />
                  <span>0{index + 1}</span>
                </span>
                <strong>{title}</strong>
                <span className="fi-description">{description}</span>
                <span className="fi-format">{format}</span>
                <span className="fi-access">
                  {allowed
                    ? access
                    : t(
                        "当前身份不可用 · ",
                        "Vai trò hiện tại không khả dụng · ",
                      ) + access}
                </span>
              </button>
            );
          },
        )}
      </div>
      <p className="fi-boundary">
        {t(
          "当前仅支持合成资料与本地规则辅助，不是实时 AI/OCR；不支持 PDF、图片或 Word 自动识别。归档可见范围沿用 K2，并非所有上级可见。四身份为本地体验，不等于真实权限或六角色拆权。",
          "Chỉ dùng dữ liệu giả lập và quy tắc cục bộ, không phải AI/OCR trực tiếp; không tự nhận dạng PDF, ảnh hay Word. Quyền đọc hồ sơ giữ nguyên K2, không mở cho mọi cấp trên. Bốn vai trò là trải nghiệm cục bộ, không phải phân quyền thật hay sáu vai trò.",
        )}
      </p>
      {busy && (
        <p role="status">
          {t(
            "正在保存，完成后可切换用途。",
            "Đang lưu; có thể đổi mục đích sau khi hoàn tất.",
          )}
        </p>
      )}
      {note && (
        <p className="fi-drop-note" role="status">
          {t(
            "请先选择用途。刚才拖入的文件未读取、未保存，也不会带入后续流程。",
            "Hãy chọn mục đích trước. Tệp vừa thả chưa được đọc hay lưu và không được chuyển sang luồng sau.",
          )}
        </p>
      )}
    </>
  );
}

function IntakeRouter() {
  const { role, t, confirmLeave, setImportOpen, knowledgeSourceTarget } =
    useWorkspace();
  const knowledge = useKnowledge();
  const materials = useEmployeeMaterials();
  const [selected, setSelected] = useState<IntakePurpose | null>(null);
  const [note, setNote] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const [reading, setReading] = useState(false);
  const [destinationReading, setDestinationReading] = useState(false);
  const [delivery, setDelivery] = useState<IntakeDelivery>();
  const deliveryRef = useRef<IntakeDelivery | undefined>(undefined);
  const [receipt, setReceipt] = useState<IntakeReceipt>();
  const [sourceRequest, setSourceRequest] = useState<KnowledgeSourceTarget>();
  const [sourceNotice, setSourceNotice] = useState<
    "" | "loading" | "unavailable"
  >("");
  const consumedSource = useRef(0);
  const chooser = useRef<HTMLElement>(null);
  const destination = useRef<HTMLDivElement>(null);
  const busy =
    reading ||
    destinationReading ||
    (selected === "knowledge"
      ? !!knowledge?.busy
      : selected === "employee"
        ? !!materials?.busy
        : false);
  const receive = useCallback((result: IntakeReceipt) => {
    if (
      deliveryRef.current?.id !== result.id ||
      deliveryRef.current.entryId !== result.entryId
    )
      return;
    deliveryRef.current = undefined;
    setDelivery(undefined);
    setReceipt(result);
  }, []);
  const cancelDelivery = () => {
    const pending = deliveryRef.current;
    if (pending)
      receive({ id: pending.id, entryId: pending.entryId, accepted: false });
  };
  useEffect(() => {
    if (!knowledgeSourceTarget) {
      setSourceNotice("");
      return;
    }
    if (consumedSource.current === knowledgeSourceTarget.request) return;
    if (
      canChooseIntake(role, "knowledge") &&
      role === knowledgeSourceTarget.role &&
      (knowledge?.status === "loading" || knowledge?.busy)
    ) {
      setSourceNotice("loading");
      return;
    }
    consumedSource.current = knowledgeSourceTarget.request;
    if (resolveKnowledgeSourceTarget(role, knowledge, knowledgeSourceTarget)) {
      cancelDelivery();
      setSelected("knowledge");
      setSourceRequest(knowledgeSourceTarget);
      setSourceNotice("");
      setNote(false);
    } else {
      setSourceRequest(undefined);
      setSourceNotice("unavailable");
    }
  }, [knowledgeSourceTarget, role, knowledge?.status, knowledge?.busy]);
  useEffect(() => {
    if (!focusRequest || selected === "roster") return;
    const target = selected ? destination.current : chooser.current;
    target?.focus();
  }, [focusRequest, selected]);
  const select = (next: IntakePurpose | null) =>
    changeIntake({
      role,
      current: selected,
      next,
      busy,
      confirmLeave,
      apply: (purpose) => {
        cancelDelivery();
        setSourceRequest(undefined);
        setSourceNotice("");
        setSelected(purpose);
        setNote(false);
        setFocusRequest((n) => n + 1);
      },
      openRoster: () => setImportOpen(true),
    });
  if (role === "employee") return null;
  const deliver = (entryId: string, purpose: IntakePurpose, file: File) => {
    if (busy || deliveryRef.current || !canChooseIntake(role, purpose))
      return false;
    const next = createIntakeDelivery(role, purpose, entryId, file);
    if (!next || !confirmLeave()) return false;
    setSourceRequest(undefined);
    setSourceNotice("");
    setSelected(purpose);
    setNote(false);
    setReceipt(undefined);
    deliveryRef.current = next;
    setDelivery(next);
    setFocusRequest((n) => n + 1);
    return true;
  };
  const intake = {
    sourceTarget: sourceRequest,
    intakeDelivery: delivery,
    onIntakeReceipt: receive,
    onIntakeReading: setDestinationReading,
  };
  const emProps = {
    intakeDelivery: delivery,
    onIntakeReceipt: receive,
    onIntakeReading: setDestinationReading,
  };
  return (
    <div className="fi-router">
      <UnifiedIntake
        busy={busy}
        pendingEntry={delivery?.entryId}
        receipt={receipt}
        onReading={setReading}
        onDeliver={deliver}
        onRoster={() => select("roster")}
        onCancel={cancelDelivery}
      />
      <section
        className="panel fi-chooser"
        aria-label={t("资料用途分流", "Phân luồng mục đích tài liệu")}
        ref={chooser}
        tabIndex={-1}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          setNote(true);
        }}
      >
        <FileIntakeChooser
          selected={selected}
          busy={busy}
          note={note}
          onSelect={select}
          onBack={() => select(null)}
        />
        {sourceNotice && (
          <p role="status" className="fi-drop-note">
            {t(
              sourceNotice === "loading"
                ? "正在核对原资料目标，请等待读取完成。"
                : "所选原资料已不在本人待整理范围或记录不可用，未自动打开其他资料；可按原权限手动选择用途。",
              sourceNotice === "loading"
                ? "Đang kiểm tra nguồn đích; chờ đọc xong."
                : "Nguồn không còn trong danh sách chờ của tôi hoặc không khả dụng; không tự mở nguồn khác. Có thể chọn mục đích thủ công theo quyền gốc.",
            )}
          </p>
        )}
      </section>
      {selected && (
        <div
          ref={destination}
          tabIndex={-1}
          className="fi-destination"
          role="region"
          aria-label={t("当前资料流程", "Luồng tài liệu hiện tại")}
        >
          {selected === "knowledge" && <KnowledgeFilePanel {...intake} />}
          {selected === "employee" && <EmployeeMaterialsPanel {...emProps} />}
          {selected === "roster" && (
            <section className="panel fi-roster">
              <h2>
                {t(
                  "员工名单 · 原审核台",
                  "Danh sách nhân viên · Bàn kiểm tra hiện có",
                )}
              </h2>
              <p>
                {t(
                  "导入窗口关闭后可从这里重新打开，已保存进度沿用原续办入口。选择用途本身不会导入员工或归档个人材料。",
                  "Mở lại cửa sổ tại đây sau khi đóng; tiến độ đã lưu dùng lối tiếp tục cũ. Chọn mục đích không tự nhập nhân viên hay lưu hồ sơ cá nhân.",
                )}
              </p>
              <button
                type="button"
                className="button primary"
                onClick={() => select("roster")}
              >
                {t("打开员工名单审核台", "Mở bàn kiểm tra danh sách")}
              </button>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export function FileIntakeRouter() {
  const { role } = useWorkspace();
  return <IntakeRouter key={role} />;
}
