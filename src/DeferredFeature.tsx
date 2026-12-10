import {
  Component,
  Suspense,
  lazy,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { useWorkspace } from "./context";
import { Modal } from "./ui";

export class FeatureLoadError extends Error {
  constructor(cause: unknown) {
    super("Feature module could not be loaded", { cause });
    this.name = "FeatureLoadError";
  }
}

export async function loadFeature<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
) {
  try {
    return await load();
  } catch (cause) {
    throw new FeatureLoadError(cause);
  }
}

export class FeatureLoadBoundary extends Component<
  { children: ReactNode; failed: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError(error: unknown) {
    // A mounted editor's runtime error is not a failed download or a safe retry.
    if (!(error instanceof FeatureLoadError)) throw error;
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.failed : this.props.children;
  }
}

export function createDeferredFeature<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
) {
  const makeComponent = () => lazy(() => loadFeature(load));
  const initial = makeComponent();
  return function DeferredFeature({
    featureProps,
    loading,
    failed,
  }: {
    featureProps: P;
    loading: ReactNode;
    failed: (retry: () => void) => ReactNode;
  }) {
    const [{ View, attempt }, setAttempt] = useState(() => ({
      View: initial,
      attempt: 0,
    }));
    const retry = () =>
      setAttempt((old) => ({
        View: makeComponent(),
        attempt: old.attempt + 1,
      }));
    return (
      <FeatureLoadBoundary key={attempt} failed={failed(retry)}>
        <Suspense fallback={loading}>
          <View {...featureProps} />
        </Suspense>
      </FeatureLoadBoundary>
    );
  };
}

export function FeatureLoadNotice({
  kind,
  retry,
  close,
}: {
  kind: "recruitment" | "roster";
  retry?: () => void;
  close?: () => void;
}) {
  const { t } = useWorkspace();
  const name =
    kind === "recruitment"
      ? t("招聘协作", "Tuyển dụng")
      : t("名单审核", "Rà soát danh sách");
  const content = (
    <section
      className="deferred-feature"
      role={retry ? "alert" : "status"}
      aria-busy={!retry}
    >
      <h2>
        {retry
          ? t(`${name}暂时无法加载`, `Chưa tải được ${name}`)
          : t(`正在加载${name}…`, `Đang tải ${name}…`)}
      </h2>
      <p>
        {retry
          ? t(
              "界面代码未能载入，没有执行提交或重置。请检查本地服务与连接后重试；也可以先返回其他页面。",
              "Chưa tải được mã giao diện, không gửi hay đặt lại dữ liệu. Kiểm tra dịch vụ cục bộ và kết nối rồi thử lại; có thể quay về trang khác.",
            )
          : t(
              "首次打开时按需载入界面，请稍候；不会自动提交或重置数据。",
              "Tải giao diện khi mở lần đầu, vui lòng chờ; không tự gửi hay đặt lại dữ liệu.",
            )}
      </p>
      {retry && (
        <>
          <button className="button" onClick={retry}>
            {t("重试加载界面", "Thử tải lại giao diện")}
          </button>
          <p className="muted small">
            {t(
              "重试仍失败时，浏览器可能保留了失败的模块结果。请先保存其他页面的编辑，再手动刷新；不要清空浏览器数据。",
              "Nếu vẫn lỗi, trình duyệt có thể lưu kết quả tải mô-đun thất bại. Lưu chỉnh sửa ở trang khác trước khi tự làm mới; không xóa dữ liệu trình duyệt.",
            )}
          </p>
        </>
      )}
    </section>
  );
  return close ? (
    <Modal title={name} close={close} wide>
      {content}
    </Modal>
  ) : (
    content
  );
}
