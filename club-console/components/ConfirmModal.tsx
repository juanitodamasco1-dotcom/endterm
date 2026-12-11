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
      <div style={{ padding: "4px 2px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            marginBottom: "10px",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: "38px",
              height: "38px",
              borderRadius: "10px",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              background: danger
                ? "rgba(239, 68, 68, 0.14)"
                : "rgba(234, 179, 8, 0.16)",
              border: danger
                ? "1px solid rgba(239, 68, 68, 0.35)"
                : "1px solid rgba(234, 179, 8, 0.35)",
              color: danger ? "#f87171" : "#fbbf24",
              fontSize: "18px",
              fontWeight: 700,
            }}
          >
            {danger ? "!" : "?"}
          </span>
          <div>
            <h3 style={{ margin: 0, fontSize: "17px", fontWeight: 700 }}>
              {title}
            </h3>
          </div>
        </div>

        <p
          style={{
            margin: "0 0 20px",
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
            justifyContent: "flex-end",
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
