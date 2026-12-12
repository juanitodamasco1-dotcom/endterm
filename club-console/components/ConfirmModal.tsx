"use client";

import React from "react";
import { Modal } from "@/components/Modal";

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <Modal open={open} onClose={onCancel}>
      <div style={{ padding: "8px 4px", textAlign: "center" }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "10px",
            marginBottom: "10px",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "12px",
              display: "grid",
              placeItems: "center",
              background: danger
                ? "rgba(239, 68, 68, 0.16)"
                : "rgba(234, 179, 8, 0.18)",
              border: danger
                ? "1px solid rgba(239, 68, 68, 0.4)"
                : "1px solid rgba(234, 179, 8, 0.4)",
              color: danger ? "#f87171" : "#fbbf24",
              fontSize: "20px",
              fontWeight: 700,
            }}
          >
            {danger ? "!" : "?"}
          </span>
          <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
            {title}
          </h3>
        </div>

        <p
          style={{
            margin: "0 auto 22px",
            maxWidth: "360px",
            fontSize: "14px",
            lineHeight: 1.5,
            color: "var(--muted)",
          }}
        >
          {message}
        </p>

        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: "10px",
          }}
        >
          <button type="button" className="btn ghost" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? "danger" : "primary"}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
