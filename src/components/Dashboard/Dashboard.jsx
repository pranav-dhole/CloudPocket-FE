import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useUser } from "../../context/UserContext";

import FolderCard from "../FolderCard/FolderCard";
import FileCard from "../FileCard/FileCard";
import ProfileMenu from "../ProfileMenu/ProfileMenu";

import "./Dashboard.css";

const BASE_URL = import.meta.env.VITE_BASE_URL;

const Dashboard = () => {
  const [filesList, setFilesList] = useState([]);
  const [foldersList, setFoldersList] = useState([]);

  const [progress, setProgress] = useState("0");
  const [showProgress, setShowProgress] = useState(false);
  const [showSuccessMsg, setShowSuccessMsg] = useState(false);
  const [showErrorMsg, setShowErrorMsg] = useState({ success: false, msg: "" });

  const [createFolderName, setCreateFolderName] = useState("");
  const [folderName, setFolderName] = useState("");

  const [renameFolderName, setRenameFolderName] = useState("");
  const [newFileName, setNewFileName] = useState("");

  const [renameTarget, setRenameTarget] = useState(null);
  const [showCreateFolder, setShowCreateFolder] = useState(false);

  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedFolder, setSelectedFolder] = useState(null);

  const [breadcrumbs, setBreadcrumbs] = useState([]);

  const fileInputRef = useRef(null);

  const errorTimeoutRef = useRef(null);
  const successTimeoutRef = useRef(null);
  const reservedBytesRef = useRef(0);

  const location = useLocation();
  const navigate = useNavigate();
  const { folderId } = useParams();
  const { user, refreshUser } = useUser();

  useEffect(() => {
    fetchData();
  }, [folderId]);

  useEffect(() => {
    return () => {
      clearTimeout(errorTimeoutRef.current);
      clearTimeout(successTimeoutRef.current);
    };
  }, []);

  function triggerErrorMsg(msg) {
    clearTimeout(errorTimeoutRef.current);
    setShowErrorMsg({ success: true, msg });
    errorTimeoutRef.current = setTimeout(() => {
      setShowErrorMsg({ success: false, msg: "" });
    }, 2000);
  }

  function triggerSuccessMsg() {
    clearTimeout(successTimeoutRef.current);
    setShowSuccessMsg(true);
    successTimeoutRef.current = setTimeout(() => {
      setShowSuccessMsg(false);
    }, 2000);
  }

  function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) {
      return "0 Bytes";
    }

    const KB = 1024;
    const MB = KB * 1024;
    const GB = MB * 1024;

    if (bytes < KB) {
      return `${Math.round(bytes)} Bytes`;
    }

    if (bytes < MB) {
      return `${(bytes / KB).toFixed(2)} KB`;
    }

    if (bytes < GB) {
      return `${(bytes / MB).toFixed(2)} MB`;
    }

    return `${(bytes / GB).toFixed(2)} GB`;
  }

  function formatBreadcrumbPath(crumbs = [], extraName = "") {
    const names = crumbs.map((c) => c.name).filter(Boolean);
    if (extraName) names.push(extraName);
    return names.length ? names.join(" / ") : "My Files";
  }

  async function fetchData() {
    try {
      const res = await fetch(`${BASE_URL}/folder/${folderId || ""}`, {
        credentials: "include",
      });

      if (!res.ok) {
        console.error(
          `Failed to fetch folder: ${res.status} ${res.statusText}`,
        );
        if (res.status === 401) {
          navigate("/login");
        }
        return;
      }

      const data = await res.json();
      setFolderName(data.name);
      setFilesList(data.files || []);
      setBreadcrumbs(data.breadcrumbs || []);
      setFoldersList(data.folders || []);

      setNewFileName("");
      setRenameFolderName("");
      setRenameTarget(null);
    } catch (err) {
      console.error("Failed to fetch files:", err);
    }
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    const maxFileMb = Number(import.meta.env.VITE_MAX_FILE_SIZE);
    const maxBytes =
      Number.isFinite(maxFileMb) && maxFileMb > 0
        ? maxFileMb * 1024 * 1024
        : Infinity;

    if (file.size > maxBytes) {
      triggerErrorMsg(`File size is exceeding ${maxFileMb} MB`);
      return;
    }

    const maxStorageGb = Number(import.meta.env.VITE_STORAGE_MAX_SIZE);
    const maxStorageBytes =
      Number.isFinite(maxStorageGb) && maxStorageGb > 0
        ? maxStorageGb * 1024 ** 3
        : Infinity;

    const usedBytes = Number(user?.sizeUsed ?? 0);
    const effectiveUsed = usedBytes + reservedBytesRef.current;

    if (effectiveUsed + file.size > maxStorageBytes) {
      triggerErrorMsg("Not enough storage space left for this file.");
      return;
    }

    const res = await fetch(`${BASE_URL}/files/uploads/initiate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: file.name,
        size: file.size,
        contentType: file.type,
        parentFolderId: folderId,
      }),
      credentials: "include",
    });
    const data = await res.json();

    reservedBytesRef.current += file.size;
    let released = false;
    const releaseReservation = () => {
      if (released) return;
      released = true;
      reservedBytesRef.current = Math.max(
        0,
        reservedBytesRef.current - file.size,
      );
    };

    let abortedForSize = false;

    setShowProgress(true);
    setProgress("0");

    const xhr = new XMLHttpRequest();
    xhr.open("PUT", data.uploadSignedUrl);

    xhr.addEventListener("load", async () => {
      await fetch(`${BASE_URL}/files/uploads/complete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fileId: data.fileId,
        }),
        credentials: "include",
      });

      setShowProgress(false);
      releaseReservation();

      if (xhr.status === 413 || xhr.status === 409) {
        triggerErrorMsg("Storage quota exceeded.");
        await refreshUser?.();
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        triggerErrorMsg("File upload failed.");
        return;
      }

      triggerSuccessMsg();

      await Promise.all([fetchData(), refreshUser?.()]);
    });

    const onTerminalFailure = (msg) => {
      setShowProgress(false);
      releaseReservation();
      triggerErrorMsg(msg);
    };

    xhr.addEventListener("error", () =>
      onTerminalFailure("File upload failed."),
    );
    xhr.addEventListener("abort", () => {
      if (abortedForSize) {
        onTerminalFailure(`File size is exceeding ${maxFileMb} MB`);
        return;
      }
      onTerminalFailure("Upload aborted.");
    });

    xhr.upload.addEventListener("progress", (evt) => {
      if (Number.isFinite(maxBytes) && evt.loaded > maxBytes) {
        abortedForSize = true;
        xhr.abort();
        return;
      }
      if (!evt.lengthComputable) return;
      setProgress(((evt.loaded / evt.total) * 100).toFixed(1));
    });

    xhr.send(file);
  }

  function handleUploadClick() {
    fileInputRef.current?.click();
  }

  async function handleFileDelete(fileId) {
    try {
      const res = await fetch(`${BASE_URL}/files/${fileId}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!res.ok) {
        console.error("File delete failed");
        return;
      }
      fetchData();
    } catch (err) {
      console.error("File delete failed:", err);
    }
  }

  async function handleFolderDelete(folderIdToDelete) {
    try {
      const res = await fetch(`${BASE_URL}/folder/${folderIdToDelete}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!res.ok) {
        console.error("Folder delete failed");
        return;
      }

      // If the folder being deleted is the folder
      // we're currently inside, go back to its parent.
      if (folderIdToDelete === folderId) {
        navigate("/");
        return;
      }

      fetchData();
    } catch (err) {
      console.error("Folder delete failed:", err);
    }
  }

  async function handleFolderCreation() {
    if (!createFolderName.trim()) return;

    try {
      const res = await fetch(`${BASE_URL}/folder/${folderId || ""}`, {
        method: "POST",
        headers: {
          folderName: createFolderName.trim(),
        },
        credentials: "include",
      });

      if (res.ok) {
        setCreateFolderName("");
        setShowCreateFolder(false);
        fetchData();
      }
    } catch (err) {
      console.error("Folder creation failed:", err);
    }
  }

  async function handleFileRename(fileId) {
    if (!newFileName.trim()) return;

    try {
      const res = await fetch(`${BASE_URL}/files/${fileId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          newFileName: newFileName.trim(),
        }),
        credentials: "include",
      });

      const data = await res.json();

      if (res.ok) {
        setRenameTarget(null);
        setNewFileName("");
        fetchData();
      } else {
        console.error("Rename failed:", data);
      }
    } catch (err) {
      console.error("File rename failed:", err);
    }
  }

  async function handleFolderRename(folderIdToRename) {
    if (!renameFolderName.trim()) return;

    try {
      const res = await fetch(`${BASE_URL}/folder/${folderIdToRename}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          newFolderName: renameFolderName.trim(),
        }),
        credentials: "include",
      });

      const data = await res.json();

      if (res.ok) {
        setRenameTarget(null);
        setRenameFolderName("");
        fetchData();
      } else {
        console.error("Rename failed:", data);
      }
    } catch (err) {
      console.error("Folder rename failed:", err);
    }
  }

  function handleFolderOpen(id) {
    navigate(`/folder/${id}`);
  }

  function handleFolderRenameStart(id, folderName) {
    setRenameTarget({
      id,
      type: "folder",
    });

    setRenameFolderName(folderName);
  }

  function handleFileRenameStart(id, fileName) {
    setRenameTarget({
      id,
      type: "file",
    });

    setNewFileName(fileName);
  }

  function closeRename() {
    setRenameTarget(null);
    setNewFileName("");
    setRenameFolderName("");
  }

  const currentFolderName = location.pathname === "/" ? "My Files" : folderName;

  const hasItems = foldersList.length > 0 || filesList.length > 0;

  return (
    <div className="dashboard">
      <header className="dashboard__navbar">
        <Link to="/" className="dashboard__brand">
          <span className="dashboard__brand-icon">☁</span>
          <span>cloudpockets</span>
        </Link>

        <div className="dashboard__navbar-actions">
          <button
            type="button"
            className="dashboard__nav-button dashboard__nav-button--folder"
            onClick={() => setShowCreateFolder(true)}
          >
            <span>＋</span>
            New Folder
          </button>

          <button
            type="button"
            className="dashboard__nav-button dashboard__nav-button--upload"
            onClick={handleUploadClick}
          >
            <span>↑</span>
            Upload
          </button>

          <input
            ref={fileInputRef}
            type="file"
            className="dashboard__file-input"
            onChange={handleFileUpload}
          />

          <ProfileMenu />
        </div>
      </header>

      <main className="dashboard__content">
        <nav className="dashboard__breadcrumbs" aria-label="Breadcrumb">
          <button
            type="button"
            className="dashboard__breadcrumb-btn"
            onClick={() => navigate("/")}
          >
            My Files
          </button>

          {breadcrumbs.map((crumb, index) => {
            const isLast = index === breadcrumbs.length - 1;

            return (
              <span key={crumb.id} className="dashboard__breadcrumb-item">
                <span className="dashboard__breadcrumb-sep">/</span>
                {isLast ? (
                  <span
                    className="dashboard__breadcrumb-current"
                    aria-current="page"
                  >
                    {crumb.name}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="dashboard__breadcrumb-btn"
                    onClick={() => handleFolderOpen(crumb.id)}
                  >
                    {crumb.name}
                  </button>
                )}
              </span>
            );
          })}
        </nav>

        <div className="dashboard__heading">
          <div>
            <p className="dashboard__eyebrow">Storage</p>

            <h1 className="dashboard__title">{currentFolderName}</h1>
          </div>

          {showProgress && (
            <div className="dashboard__upload-progress">
              <div className="dashboard__progress-top">
                <span>Uploading...</span>
                <span>{progress}%</span>
              </div>

              <div className="dashboard__progress-track">
                <div
                  className="dashboard__progress-bar"
                  style={{
                    width: `${progress}%`,
                  }}
                />
              </div>
            </div>
          )}

          {showSuccessMsg && (
            <div className="dashboard__success">File uploaded successfully</div>
          )}

          {showErrorMsg.success && (
            <div className="dashboard__error">{showErrorMsg.msg}</div>
          )}
        </div>

        {hasItems ? (
          <section className="dashboard__grid">
            {foldersList.map(({ id, name, folderSize, path }) => (
              <FolderCard
                key={`folder-${id}`}
                id={id}
                folderName={name}
                folderSize={folderSize}
                onOpen={handleFolderOpen}
                onRename={handleFolderRenameStart}
                onDelete={handleFolderDelete}
                onDetails={(details) => {
                  setSelectedFolder({
                    ...details,
                    path,
                    pathLabel: formatBreadcrumbPath(breadcrumbs, name),
                  });
                }}
              />
            ))}

            {filesList.map(({ id, name, fileSize, fileExtension }) => (
              <FileCard
                key={`file-${id}`}
                id={id}
                fileName={name}
                fileSize={fileSize}
                fileExtension={fileExtension}
                baseUrl={BASE_URL}
                onRename={handleFileRenameStart}
                onDelete={handleFileDelete}
                onDetails={(details) => {
                  setSelectedFile({
                    ...details,
                    pathLabel: formatBreadcrumbPath(breadcrumbs, name),
                  });
                }}
              />
            ))}
          </section>
        ) : (
          <section className="dashboard__empty">
            <div className="dashboard__empty-icon">☁</div>

            <h2>Your storage is empty</h2>

            <p>Upload a file or create a folder to get started.</p>

            <div className="dashboard__empty-actions">
              <button type="button" onClick={handleUploadClick}>
                ↑ Upload a file
              </button>

              <button type="button" onClick={() => setShowCreateFolder(true)}>
                ＋ Create folder
              </button>
            </div>
          </section>
        )}
      </main>

      {showCreateFolder && (
        <div
          className="dashboard__modal-backdrop"
          onClick={() => setShowCreateFolder(false)}
        >
          <div
            className="dashboard__modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dashboard__modal-header">
              <div>
                <p className="dashboard__eyebrow">New folder</p>

                <h2>Create a folder</h2>
              </div>

              <button
                type="button"
                className="dashboard__modal-close"
                onClick={() => setShowCreateFolder(false)}
              >
                ×
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleFolderCreation();
              }}
            >
              <label htmlFor="folder-name">Folder name</label>

              <input
                id="folder-name"
                type="text"
                placeholder="e.g. Projects"
                value={createFolderName}
                onChange={(e) => setCreateFolderName(e.target.value)}
                autoFocus
              />

              <div className="dashboard__modal-actions">
                <button
                  type="button"
                  className="dashboard__modal-cancel"
                  onClick={() => {
                    setShowCreateFolder(false);
                    setCreateFolderName("");
                  }}
                >
                  Cancel
                </button>

                <button type="submit" className="dashboard__modal-create">
                  Create folder
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {renameTarget && (
        <div className="dashboard__modal-backdrop" onClick={closeRename}>
          <div
            className="dashboard__modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dashboard__modal-header">
              <div>
                <p className="dashboard__eyebrow">Rename</p>

                <h2>
                  {renameTarget.type === "file"
                    ? "Rename file"
                    : "Rename folder"}
                </h2>
              </div>

              <button
                type="button"
                className="dashboard__modal-close"
                onClick={closeRename}
              >
                ×
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();

                if (renameTarget.type === "file") {
                  handleFileRename(renameTarget.id);
                } else {
                  handleFolderRename(renameTarget.id);
                }
              }}
            >
              <label htmlFor="rename-input">New name</label>

              <input
                id="rename-input"
                type="text"
                value={
                  renameTarget.type === "file" ? newFileName : renameFolderName
                }
                onChange={(e) => {
                  if (renameTarget.type === "file") {
                    setNewFileName(e.target.value);
                  } else {
                    setRenameFolderName(e.target.value);
                  }
                }}
                autoFocus
              />

              <div className="dashboard__modal-actions">
                <button
                  type="button"
                  className="dashboard__modal-cancel"
                  onClick={closeRename}
                >
                  Cancel
                </button>

                <button type="submit" className="dashboard__modal-create">
                  Save changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedFile && (
        <div
          className="dashboard__modal-backdrop"
          onClick={() => setSelectedFile(null)}
        >
          <div
            className="dashboard__modal file-details-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dashboard__modal-header">
              <div>
                <p className="dashboard__eyebrow">File information</p>
                <h2>File details</h2>
              </div>

              <button
                type="button"
                className="dashboard__modal-close"
                onClick={() => setSelectedFile(null)}
              >
                ×
              </button>
            </div>

            <div className="file-details-modal__content">
              <div className="file-details-modal__row">
                <span>Name</span>
                <strong title={selectedFile.name}>{selectedFile.name}</strong>
              </div>

              <div className="file-details-modal__row">
                <span>Size</span>
                <strong>{formatFileSize(selectedFile.fileSize)}</strong>
              </div>

              <div className="file-details-modal__row">
                <span>Type</span>
                <strong>
                  {selectedFile.fileExtension
                    ? selectedFile.fileExtension.toUpperCase()
                    : "Unknown"}
                </strong>
              </div>

              <div className="file-details-modal__row">
                <span>Path</span>
                <strong
                  title={selectedFile.pathLabel}
                  className="file-details-modal__unavailable"
                >
                  {selectedFile.pathLabel ||
                    formatBreadcrumbPath(breadcrumbs, selectedFile.name)}
                </strong>
              </div>
            </div>

            <div className="dashboard__modal-actions">
              <button
                type="button"
                className="dashboard__modal-create"
                onClick={() => setSelectedFile(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedFolder && (
        <div
          className="dashboard__modal-backdrop"
          onClick={() => setSelectedFolder(null)}
        >
          <div
            className="dashboard__modal file-details-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dashboard__modal-header">
              <div>
                <p className="dashboard__eyebrow">Folder information</p>
                <h2>Folder details</h2>
              </div>

              <button
                type="button"
                className="dashboard__modal-close"
                onClick={() => setSelectedFolder(null)}
              >
                ×
              </button>
            </div>

            <div className="file-details-modal__content">
              <div className="file-details-modal__row">
                <span>Name</span>
                <strong title={selectedFolder.name}>
                  {selectedFolder.name}
                </strong>
              </div>

              <div className="file-details-modal__row">
                <span>Folder ID</span>
                <strong>{selectedFolder.id}</strong>
              </div>

              <div className="file-details-modal__row">
                <span>Size</span>
                <strong>
                  {formatFileSize(selectedFolder.folderSize || 0)}
                </strong>
              </div>

              <div className="file-details-modal__row">
                <span>Path</span>
                <strong
                  title={selectedFolder.pathLabel}
                  className="file-details-modal__unavailable"
                >
                  {selectedFolder.pathLabel ||
                    formatBreadcrumbPath(breadcrumbs, selectedFolder.name)}
                </strong>
              </div>
            </div>

            <div className="dashboard__modal-actions">
              <button
                type="button"
                className="dashboard__modal-create"
                onClick={() => setSelectedFolder(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
