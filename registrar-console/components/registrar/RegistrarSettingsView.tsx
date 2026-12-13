"use client";

import { PasswordInput } from "@/components/PasswordInput";
import React, { useState } from "react";
import { sha256Hex } from "@/lib/utils";
import { LoadingButton, useAsyncAction } from "@/components/Loading";
import { useToast } from "@/components/ToastProvider";

interface RegistrarSettingsViewProps {
  onChangePassword: (newHash: string) => void;
}

export function RegistrarSettingsView({
  onChangePassword,
}: RegistrarSettingsViewProps) {
  const { toast } = useToast();
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");

  const handleUpdatePass = async () => {
    const a = p1.trim();
    const b = p2.trim();
    if (a.length < 6) {
      toast("Use at least 6 characters.", true);
      return;
    }
    if (a !== b) {
      toast("Passwords don't match.", true);
      return;
    }
    const hash = await sha256Hex(a);
    onChangePassword(hash);
    setP1("");
    setP2("");
    toast("Password updated.");
  };

  const [runUpdatePass, updatingPass] = useAsyncAction(handleUpdatePass, 450);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Console-level preferences.</p>
        </div>
        <div className="head-actions" />
      </div>

      <div className="card" style={{ maxWidth: "480px" }}>
        <h3 className="card-title" style={{ fontSize: "14px" }}>
          Change password
        </h3>
        <div className="field">
          <label htmlFor="newPass">New password</label>
          <PasswordInput
            id="newPass"
            value={p1}
            onChange={(e) => setP1(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="newPass2">Confirm</label>
          <PasswordInput
            id="newPass2"
            value={p2}
            onChange={(e) => setP2(e.target.value)}
          />
        </div>
        <LoadingButton
          className="btn primary"
          onClick={() => runUpdatePass()}
          loading={updatingPass}
          loadingText="Updating…"
        >
          Update password
        </LoadingButton>
      </div>
    </>
  );
}
