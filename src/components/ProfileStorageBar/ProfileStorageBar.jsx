import "./ProfileStorageBar.css";

export const BYTES_PER_GB = 1024 ** 3; // Use 1e9 if backend uses decimal GB
const STORAGE_WARNING_PERCENT = 80; // Match your 80% rule

function formatGB(bytes) {
  return `${(bytes / BYTES_PER_GB).toFixed(2)} GB`;
}

export default function ProfileStorageBar({ usedBytes, totalBytes }) {
  const rawPercent = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0;
  const clampedPercent = Math.min(100, Math.max(0, rawPercent));
  const isNearFull = rawPercent >= STORAGE_WARNING_PERCENT;

  return (
    <div className="profile-menu__storage">
      <div className="profile-menu__storage-header">
        <span className="profile-menu__storage-label">Storage</span>
        <span className="profile-menu__storage-value">
          {formatGB(usedBytes)} / {formatGB(totalBytes)}
        </span>
      </div>

      <div
        role="progressbar"
        aria-valuenow={Math.round(clampedPercent)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="profile-menu__storage-track"
      >
        <div
          className={`profile-menu__storage-fill ${
            isNearFull
              ? "profile-menu__storage-fill--danger"
              : "profile-menu__storage-fill--normal"
          }`}
          style={{ width: `${clampedPercent}%` }}
        />
      </div>

      <div className="profile-menu__storage-meta">
        <span>{rawPercent.toFixed(1)}% used</span>
        {isNearFull && (
          <span className="profile-menu__storage-warning">Almost full</span>
        )}
      </div>
    </div>
  );
}
