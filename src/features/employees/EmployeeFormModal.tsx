"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Modal, Select } from "@/components/ui";

export interface StaffAccountRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: "SUPER_ADMIN" | "RECEPTIONIST" | "KITCHEN_STAFF";
  employeeId: string;
  shift: string;
  createdAt: string;
  updatedAt: string;
}

function StaffAccountFormBody({
  editingEmployee,
  onClose,
  onSaved,
}: {
  editingEmployee: StaffAccountRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEditing = Boolean(editingEmployee);
  const [role, setRole] = React.useState<"RECEPTIONIST" | "KITCHEN_STAFF">(
    editingEmployee?.role === "KITCHEN_STAFF" ? "KITCHEN_STAFF" : "RECEPTIONIST"
  );
  const [fullName, setFullName] = React.useState(
    editingEmployee?.fullName ?? ""
  );
  const [email, setEmail] = React.useState(editingEmployee?.email ?? "");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [phone, setPhone] = React.useState(editingEmployee?.phone ?? "");
  const [shift, setShift] = React.useState(
    editingEmployee?.shift ??
      (editingEmployee?.role === "KITCHEN_STAFF"
        ? "Kitchen Service"
        : "Front Desk & Check-In")
  );
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const handleRoleChange = (next: "RECEPTIONIST" | "KITCHEN_STAFF") => {
    setRole(next);
    if (!isEditing) {
      setShift(
        next === "KITCHEN_STAFF" ? "Kitchen Service" : "Front Desk & Check-In"
      );
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setError("Enter a full name (at least 2 characters).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Enter a valid login email address.");
      return;
    }
    if (!isEditing && password.length < 4) {
      setError("Set a password of at least 4 characters.");
      return;
    }
    if (isEditing && password.length > 0 && password.length < 4) {
      setError("New password must be at least 4 characters.");
      return;
    }

    setBusy(true);
    try {
      const payload: Record<string, string> = {
        fullName: cleanName,
        email: cleanEmail,
        role,
        phone: phone.trim(),
        shift: shift.trim(),
      };
      if (password.length > 0) {
        payload.password = password;
      }

      const url = editingEmployee
        ? `/api/admin/staff/${editingEmployee.id}`
        : "/api/admin/staff";
      const response = await fetch(url, {
        method: editingEmployee ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "Could not save staff account.");
      }

      toast.success(
        isEditing
          ? `Updated ${cleanEmail}${password ? " and reset password" : ""}.`
          : `Created ${role === "RECEPTIONIST" ? "Reception" : "Kitchen"} login: ${cleanEmail}.`
      );
      onSaved();
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not save staff account.";
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#E8C6BE] bg-[#FDF2F3] px-3 py-2 text-xs text-[#92505B]"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label="Role"
          required
          value={role}
          onChange={(e) =>
            handleRoleChange(e.target.value as "RECEPTIONIST" | "KITCHEN_STAFF")
          }
          options={[
            { value: "RECEPTIONIST", label: "Reception" },
            { value: "KITCHEN_STAFF", label: "Kitchen Staff" },
          ]}
        />
        <Input
          label="Full Name"
          required
          placeholder={
            role === "RECEPTIONIST" ? "e.g. Front Desk" : "e.g. Main Kitchen"
          }
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
      </div>

      <Input
        label="Login Email"
        type="email"
        required
        autoComplete="off"
        placeholder={
          role === "RECEPTIONIST"
            ? "e.g. reception@club.com"
            : "e.g. kitchen@club.com"
        }
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />

      <Input
        label={isEditing ? "New Password (optional)" : "Password"}
        type={showPassword ? "text" : "password"}
        required={!isEditing}
        autoComplete="new-password"
        placeholder={
          isEditing
            ? "Leave blank to keep current password"
            : "Enter login password (min 4 chars)"
        }
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        rightElement={
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="cursor-pointer rounded p-1 text-[#806C6D] hover:text-[#92505B]"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Mobile Number (optional)"
          type="tel"
          placeholder="10-digit number"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <Input
          label="Shift (optional)"
          placeholder="e.g. Evening Shift"
          value={shift}
          onChange={(e) => setShift(e.target.value)}
        />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-[#E8D5CF] pt-4">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isLoading={busy}>
          {isEditing ? "Save Changes" : "Create Account"}
        </Button>
      </div>
    </form>
  );
}

export function EmployeeFormModal({
  open,
  onClose,
  editingEmployee,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editingEmployee: StaffAccountRecord | null;
  onSaved: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editingEmployee
          ? `Edit Staff · ${editingEmployee.fullName}`
          : "Create Reception / Kitchen Login"
      }
      description={
        editingEmployee
          ? "Update email, role, shift, or set a new password."
          : "Set an email and password so this Reception or Kitchen staff member can sign in at /login."
      }
      size="md"
    >
      {open && (
        <StaffAccountFormBody
          key={editingEmployee?.id ?? "new"}
          editingEmployee={editingEmployee}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}
