import React, { useState } from "react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  variant?: "pill" | "icon" | "menu";
  onInstalled?: () => void;
  onNotify?: (msg: string) => void;
  onActionStart?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = "pill",
  onInstalled,
  onNotify,
  onActionStart
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      onActionStart?.();
      const outcome = await install();
      if (outcome === "accepted") {
        onInstalled?.();
        onNotify?.("Đã cài đặt Hai chiều lên màn hình chính");
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      onNotify?.("Đã sao chép đường dẫn app");
    } catch {
      onNotify?.("Hãy mở đường dẫn app trên Chrome hoặc Safari");
    }
  };

  const downloadIcon = (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );

  return (
    <>
      {variant === "icon" && (
        <button
          id="btn-install-pwa-icon"
          className="pill-icon-btn install-icon-btn"
          type="button"
          title="Tải app về điện thoại"
          aria-label="Tải app về điện thoại"
          onClick={handleClick}
        >
          {downloadIcon}
        </button>
      )}

      {variant === "pill" && (
        <button
          id="btn-install-pwa"
          className="pwa-install-pill"
          type="button"
          onClick={handleClick}
        >
          {downloadIcon}
          <span>Tải app về điện thoại</span>
        </button>
      )}

      {variant === "menu" && (
        <button
          id="btn-menu-install-pwa"
          className="menu-action-item menu-install-item"
          type="button"
          onClick={handleClick}
        >
          <span>📲 Tải app về điện thoại (Màn hình chính)</span>
          <span className="menu-install-badge">{isInstallable ? "Cài ngay" : "Hướng dẫn"}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="pwa-guide-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div
            className="bottom-sheet pwa-guide-sheet"
            role="dialog"
            aria-label="Hướng dẫn cài đặt ứng dụng về điện thoại"
          >
            <div className="sheet-handle" />
            <div className="sheet-header">
              <h2>Tải Hai chiều về điện thoại</h2>
              <button
                className="mini-icon-action"
                type="button"
                aria-label="Đóng"
                onClick={() => setShowGuide(false)}
              >
                ✕
              </button>
            </div>

            <div className="pwa-guide-body">
              {isInIframe && (
                <p className="pwa-guide-note">
                  Bạn đang mở trong khung xem trước. Khi truy cập trực tiếp đường dẫn app trên trình duyệt điện thoại (Chrome hoặc Safari), nút cài đặt sẽ hoạt động ngay trong 1 chạm.
                </p>
              )}

              {isIOS ? (
                <ol className="pwa-guide-steps">
                  <li>
                    Mở ứng dụng bằng trình duyệt <strong>Safari</strong> trên iPhone / iPad.
                  </li>
                  <li>
                    Nhấn nút <strong>Chia sẻ</strong> (hình ô vuông có mũi tên lên ở thanh dưới cùng).
                  </li>
                  <li>
                    Cuộn xuống chọn <strong>Thêm vào Màn hình chính</strong> (Add to Home Screen) rồi nhấn <strong>Thêm</strong>.
                  </li>
                </ol>
              ) : isAndroid ? (
                <ol className="pwa-guide-steps">
                  <li>
                    Mở trực tiếp đường dẫn ứng dụng bằng trình duyệt <strong>Chrome</strong>.
                  </li>
                  <li>
                    Nhấn biểu tượng <strong>⋮</strong> (3 chấm) ở góc trên bên phải.
                  </li>
                  <li>
                    Chọn <strong>Cài đặt ứng dụng</strong> hoặc <strong>Thêm vào màn hình chính</strong> để tải về máy.
                  </li>
                </ol>
              ) : (
                <div className="pwa-guide-dual">
                  <div className="pwa-guide-card">
                    <strong>Android (Chrome)</strong>
                    <p>Mở link trên Chrome → nhấn ⋮ góc trên phải → chọn <strong>Cài đặt ứng dụng</strong>.</p>
                  </div>
                  <div className="pwa-guide-card">
                    <strong>iPhone / iPad (Safari)</strong>
                    <p>Mở link trên Safari → nhấn nút <strong>Chia sẻ</strong> → chọn <strong>Thêm vào Màn hình chính</strong>.</p>
                  </div>
                </div>
              )}

              <div className="pwa-guide-actions">
                <button
                  type="button"
                  className="pwa-guide-secondary-btn"
                  onClick={handleCopyLink}
                >
                  Sao chép link app
                </button>
                <button
                  type="button"
                  className="pwa-guide-primary-btn"
                  onClick={() => setShowGuide(false)}
                >
                  Đã hiểu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="offline-pill" role="status" aria-live="polite">
      <span className="offline-dot" aria-hidden="true" />
      <span>Ngoại tuyến — Đang dùng từ điển offline &amp; câu đã lưu</span>
    </div>
  );
};
