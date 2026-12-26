"use client";

import * as React from "react";
import {
  Building2,
  Coins,
  Grid2x2,
  Image as ImageIcon,
  RotateCcw,
  Save,
  Settings,
  Sliders,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ClubLogo,
  ConfirmDialog,
  Input,
  LoadingState,
  PageHeader,
  Select,
  StatusBadge,
} from "@/components/ui";
import { CHIP_DENOMINATIONS } from "@/features/chips/constants";
import {
  useBrandingStore,
  useChipsCashierStore,
  useClubOperationsStore,
  useDealerRunnerStore,
  useEmployeesStore,
  useNotificationsStore,
  useSettingsStore,
  useSettlementsStore,
} from "@/store";
import type { ChipDenomination, ClubSettingsStateData } from "@/types";
import { cn, formatINR } from "@/utils";

type SettingsTab =
  | "profile"
  | "logo"
  | "tables"
  | "seats"
  | "chips"
  | "application";

function SettingsTabsContent({
  initialSettings,
}: {
  initialSettings: ClubSettingsStateData;
}) {
  const updateClubProfile = useSettingsStore((s) => s.updateClubProfile);
  const logoUrl = useBrandingStore((s) => s.logoUrl);
  const setBranding = useBrandingStore((s) => s.setBranding);
  const updateTableConfig = useSettingsStore((s) => s.updateTableConfig);
  const updateSeatConfig = useSettingsStore((s) => s.updateSeatConfig);
  const updateDenomination = useSettingsStore((s) => s.updateDenomination);
  const updateAppConfig = useSettingsStore((s) => s.updateAppConfig);
  const resetSettings = useSettingsStore((s) => s.resetSettings);

  const resetDemoOperations = useClubOperationsStore(
    (s) => s.resetDemoOperations
  );
  const resetDemoChipsAndCashier = useChipsCashierStore(
    (s) => s.resetDemoChipsAndCashier
  );
  const resetDemoDealerRunner = useDealerRunnerStore(
    (s) => s.resetDemoDealerRunner
  );
  const resetDemoSettlements = useSettlementsStore(
    (s) => s.resetDemoSettlements
  );
  const resetDemoNotifications = useNotificationsStore(
    (s) => s.resetDemoNotifications
  );
  const resetDemoEmployees = useEmployeesStore((s) => s.resetDemoEmployees);

  const [activeTab, setActiveTab] = React.useState<SettingsTab>("profile");
  const [resetAllOpen, setResetAllOpen] = React.useState(false);
  const [isUpdatingLogo, setIsUpdatingLogo] = React.useState(false);
  const [isSavingProfile, setIsSavingProfile] = React.useState(false);

  const [profileForm, setProfileForm] = React.useState(
    initialSettings.clubProfile
  );
  const [tableForm, setTableForm] = React.useState(initialSettings.tableConfig);
  const [seatForm, setSeatForm] = React.useState(initialSettings.seatConfig);
  const [appForm, setAppForm] = React.useState(initialSettings.appConfig);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleSaveProfile = async () => {
    setIsSavingProfile(true);
    try {
      const response = await fetch("/api/admin/branding", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clubName: profileForm.clubName }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        clubName?: string;
        logoUrl?: string | null;
        updatedAt?: string | null;
        message?: string | string[];
      };
      if (!response.ok) {
        const message = Array.isArray(data.message)
          ? data.message[0]
          : data.message;
        throw new Error(message || "Could not save club profile.");
      }
      setBranding({
        clubName: data.clubName ?? profileForm.clubName,
        logoUrl: data.logoUrl ?? null,
        updatedAt: data.updatedAt ?? null,
      });
      updateClubProfile({
        ...profileForm,
        clubName: data.clubName ?? profileForm.clubName,
      });
      toast.success("Club profile saved and synced across all dashboards.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save club profile."
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleLogoUpload = async (file: File) => {
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type)) {
      toast.error("Please select a PNG, JPG, or WebP image file.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error("Logo image must be 3 MB or smaller.");
      return;
    }

    setIsUpdatingLogo(true);
    try {
      const formData = new FormData();
      formData.append("logo", file);
      const response = await fetch("/api/admin/branding/logo", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json().catch(() => ({}))) as {
        clubName?: string;
        logoUrl?: string | null;
        updatedAt?: string | null;
        message?: string | string[];
      };
      if (!response.ok) {
        const message = Array.isArray(data.message)
          ? data.message[0]
          : data.message;
        throw new Error(message || "Could not upload club logo.");
      }
      setBranding({
        clubName: data.clubName,
        logoUrl: data.logoUrl ?? null,
        updatedAt: data.updatedAt ?? null,
      });
      toast.success("Club logo updated across all dashboards.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not upload club logo."
      );
    } finally {
      setIsUpdatingLogo(false);
    }
  };

  const handleLogoRemove = async () => {
    setIsUpdatingLogo(true);
    try {
      const response = await fetch("/api/admin/branding/logo", {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => ({}))) as {
        clubName?: string;
        logoUrl?: string | null;
        updatedAt?: string | null;
        message?: string | string[];
      };
      if (!response.ok) {
        const message = Array.isArray(data.message)
          ? data.message[0]
          : data.message;
        throw new Error(message || "Could not restore default emblem.");
      }
      setBranding({
        clubName: data.clubName,
        logoUrl: null,
        updatedAt: null,
      });
      toast.info("Restored default Spade emblem across all dashboards.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not restore default emblem."
      );
    } finally {
      setIsUpdatingLogo(false);
    }
  };

  const handleResetAllDemoData = () => {
    resetDemoOperations();
    resetDemoChipsAndCashier();
    resetDemoDealerRunner();
    resetDemoSettlements();
    resetDemoNotifications();
    resetDemoEmployees();
    resetSettings();
    setResetAllOpen(false);
    toast.success(
      "Operational state reset to clean defaults."
    );
  };

  const tabs: {
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "profile", label: "Club Profile", icon: Building2 },
    { id: "logo", label: "Logo", icon: ImageIcon },
    { id: "tables", label: "Table Config", icon: Grid2x2 },
    { id: "seats", label: "Seat Config", icon: Sliders },
    { id: "chips", label: "Chip Denominations", icon: Coins },
    { id: "application", label: "Application", icon: Settings },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Club & Application Settings"
        description="Configure club profile, brand logo, table & seat rules, chip denominations, and global demo preferences."
        breadcrumbs={[
          { label: "Administration" },
          { label: "Settings" },
        ]}
        badge={<StatusBadge label="Persisted Locally" variant="gold" />}
        actions={
          <Button
            variant="danger"
            size="sm"
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={() => setResetAllOpen(true)}
          >
            Reset All Demo Data
          </Button>
        }
      />

      {/* Tabs */}
      <div className="border-b border-[#E8D5CF] overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer",
                  isActive
                    ? "border-[#B76E79] text-[#92505B] font-semibold"
                    : "border-transparent text-[#806C6D] hover:border-[#E8C6BE] hover:text-[#49363A]"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4",
                    isActive ? "text-[#92505B]" : "text-[#A18B8C]"
                  )}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. CLUB PROFILE */}
      {activeTab === "profile" && (
        <Card>
          <CardHeader>
            <CardTitle>Club Profile</CardTitle>
            <CardDescription>
              Club name and tagline update the sidebar header across the entire application.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Club Name"
                value={profileForm.clubName}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, clubName: e.target.value }))
                }
              />
              <Input
                label="Tagline / Subtitle"
                value={profileForm.tagline}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, tagline: e.target.value }))
                }
              />
              <Input
                label="Legal Entity"
                value={profileForm.legalEntity}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, legalEntity: e.target.value }))
                }
              />
              <Input
                label="Operating Hours"
                value={profileForm.operatingHours}
                onChange={(e) =>
                  setProfileForm((p) => ({
                    ...p,
                    operatingHours: e.target.value,
                  }))
                }
              />
              <Input
                label="Contact Phone"
                value={profileForm.contactPhone}
                onChange={(e) =>
                  setProfileForm((p) => ({
                    ...p,
                    contactPhone: e.target.value,
                  }))
                }
              />
              <Input
                label="Support Email"
                value={profileForm.supportEmail}
                onChange={(e) =>
                  setProfileForm((p) => ({
                    ...p,
                    supportEmail: e.target.value,
                  }))
                }
              />
            </div>
            <Input
              label="Club Address"
              value={profileForm.address}
              onChange={(e) =>
                setProfileForm((p) => ({ ...p, address: e.target.value }))
              }
            />
            <div className="flex justify-end border-t border-[#E8D5CF] pt-4">
              <Button
                variant="primary"
                isLoading={isSavingProfile}
                leftIcon={<Save className="h-4 w-4" />}
                onClick={() => void handleSaveProfile()}
              >
                Save Club Profile
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 2. LOGO */}
      {activeTab === "logo" && (
        <Card>
          <CardHeader>
            <CardTitle>Club Brand Logo</CardTitle>
            <CardDescription>
              Upload a custom club emblem or revert to the default GT Galaxy logo.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleLogoUpload(f);
                e.target.value = "";
              }}
            />

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-[#D9A0A8] bg-[#B76E79] text-white overflow-hidden shadow-xs">
                <ClubLogo iconClassName="h-9 w-9" alt="Club Logo" />
              </div>

              <div className="space-y-2 text-xs">
                <p className="font-semibold text-[#49363A]">
                  {logoUrl
                    ? "Custom Club Logo Active"
                    : "Default GT Galaxy Logo Active"}
                </p>
                <p className="text-[#806C6D]">
                  Saved on the server and synced live to Super Admin, Reception,
                  Kitchen, Member Dashboard, and sign-in pages. PNG, JPG, or
                  WebP up to 3 MB.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isUpdatingLogo}
                    leftIcon={<Upload className="h-3.5 w-3.5" />}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Upload Logo Image
                  </Button>
                  {logoUrl && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isUpdatingLogo}
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => void handleLogoRemove()}
                    >
                      Restore Default Emblem
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 3. TABLE CONFIGURATION */}
      {activeTab === "tables" && (
        <Card>
          <CardHeader>
            <CardTitle>Table Configuration</CardTitle>
            <CardDescription>
              Default game stakes, buy-in boundaries, and settlement locking rules.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input
                label="Default Table Stakes"
                value={tableForm.defaultStakes}
                onChange={(e) =>
                  setTableForm((t) => ({ ...t, defaultStakes: e.target.value }))
                }
              />
              <Input
                label="Minimum Buy-In (₹)"
                type="number"
                value={String(tableForm.minBuyIn)}
                onChange={(e) =>
                  setTableForm((t) => ({
                    ...t,
                    minBuyIn: Number(e.target.value) || 0,
                  }))
                }
              />
              <Input
                label="Maximum Buy-In (₹)"
                type="number"
                value={String(tableForm.maxBuyIn)}
                onChange={(e) =>
                  setTableForm((t) => ({
                    ...t,
                    maxBuyIn: Number(e.target.value) || 0,
                  }))
                }
              />
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="flex items-center justify-between rounded-xl border border-[#E8D5CF] p-3.5 cursor-pointer">
                <div>
                  <p className="font-semibold text-[#49363A]">
                    Lock Seat During Settlement
                  </p>
                  <p className="text-[#806C6D]">
                    Prevent unseating until Manager, Chip Runner, and Cashier complete settlement.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={tableForm.lockSeatOnSettlement}
                  onChange={(e) =>
                    setTableForm((t) => ({
                      ...t,
                      lockSeatOnSettlement: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#92505B]"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-[#E8D5CF] p-3.5 cursor-pointer">
                <div>
                  <p className="font-semibold text-[#49363A]">
                    Auto-Prompt Dealer Session on Seating
                  </p>
                  <p className="text-[#806C6D]">
                    Highlight newly seated players on the Dealer station queue.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={tableForm.autoStartDealerSession}
                  onChange={(e) =>
                    setTableForm((t) => ({
                      ...t,
                      autoStartDealerSession: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#92505B]"
                />
              </label>
            </div>

            <div className="flex justify-end border-t border-[#E8D5CF] pt-4">
              <Button
                variant="primary"
                leftIcon={<Save className="h-4 w-4" />}
                onClick={() => {
                  updateTableConfig(tableForm);
                  toast.success("Table configuration saved.");
                }}
              >
                Save Table Settings
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 4. SEAT CONFIGURATION */}
      {activeTab === "seats" && (
        <Card>
          <CardHeader>
            <CardTitle>Seat Configuration</CardTitle>
            <CardDescription>
              Default table capacity, reservation hold duration, and double-seating prevention.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="Default Table Capacity"
                value={String(seatForm.defaultMaxSeats)}
                onChange={(e) =>
                  setSeatForm((s) => ({
                    ...s,
                    defaultMaxSeats: Number(e.target.value) === 8 ? 8 : 9,
                  }))
                }
                options={[
                  { value: "9", label: "9-Max (Standard Hold'em)" },
                  { value: "8", label: "8-Max (High Limit / PLO)" },
                ]}
              />
              <Input
                label="Reservation Hold Duration (Minutes)"
                type="number"
                value={String(seatForm.reservationHoldMinutes)}
                onChange={(e) =>
                  setSeatForm((s) => ({
                    ...s,
                    reservationHoldMinutes: Number(e.target.value) || 15,
                  }))
                }
              />
            </div>

            <label className="flex items-center justify-between rounded-xl border border-[#E8D5CF] p-3.5 text-xs cursor-pointer">
              <div>
                <p className="font-semibold text-[#49363A]">
                  Prevent Double Seat Allocation
                </p>
                <p className="text-[#806C6D]">
                  Block seating a player who already holds an active seat on any table.
                </p>
              </div>
              <input
                type="checkbox"
                checked={seatForm.preventDoubleSeating}
                onChange={(e) =>
                  setSeatForm((s) => ({
                    ...s,
                    preventDoubleSeating: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-[#92505B]"
              />
            </label>

            <div className="flex justify-end border-t border-[#E8D5CF] pt-4">
              <Button
                variant="primary"
                leftIcon={<Save className="h-4 w-4" />}
                onClick={() => {
                  updateSeatConfig(seatForm);
                  toast.success("Seat configuration saved.");
                }}
              >
                Save Seat Settings
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 5. CHIP DENOMINATIONS */}
      {activeTab === "chips" && (
        <Card>
          <CardHeader>
            <CardTitle>Chip Denominations</CardTitle>
            <CardDescription>
              Configure active chip denominations, labels, and color designations.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {CHIP_DENOMINATIONS.map((denom: ChipDenomination) => {
                const cfg = initialSettings.chipDenominations[denom];
                return (
                  <div
                    key={denom}
                    className="rounded-xl border border-[#E8D5CF] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-bold text-[#92505B]">
                        {formatINR(denom)}
                      </span>
                      <label className="inline-flex items-center gap-2 text-xs text-[#806C6D] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cfg.enabled}
                          onChange={(e) =>
                            updateDenomination(denom, {
                              ...cfg,
                              enabled: e.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-[#92505B]"
                        />
                        <span>Enabled</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <Input
                        label="Display Label"
                        value={cfg.label}
                        onChange={(e) =>
                          updateDenomination(denom, {
                            ...cfg,
                            label: e.target.value,
                          })
                        }
                      />
                      <Input
                        label="Chip Color"
                        value={cfg.colorName}
                        onChange={(e) =>
                          updateDenomination(denom, {
                            ...cfg,
                            colorName: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-[#806C6D]">
              Changes to denomination metadata save automatically to localStorage.
            </p>
          </CardContent>
        </Card>
      )}

      {/* 6. APPLICATION SETTINGS */}
      {activeTab === "application" && (
        <Card>
          <CardHeader>
            <CardTitle>Application Settings</CardTitle>
            <CardDescription>
              Global UX preferences, notification feedback, and currency display.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Primary Currency Label"
                value={appForm.currencyLabel}
                onChange={(e) =>
                  setAppForm((a) => ({ ...a, currencyLabel: e.target.value }))
                }
              />
              <Input
                label="Lounge Wait Refresh Interval (Seconds)"
                type="number"
                value={String(appForm.loungeRefreshSeconds)}
                onChange={(e) =>
                  setAppForm((a) => ({
                    ...a,
                    loungeRefreshSeconds: Number(e.target.value) || 30,
                  }))
                }
              />
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="flex items-center justify-between rounded-xl border border-[#E8D5CF] p-3.5 cursor-pointer">
                <div>
                  <p className="font-semibold text-[#49363A]">
                    Enable Toast Alerts
                  </p>
                  <p className="text-[#806C6D]">
                    Show Sonner toast notifications on workflow state transitions.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={appForm.enableToastAlerts}
                  onChange={(e) =>
                    setAppForm((a) => ({
                      ...a,
                      enableToastAlerts: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#92505B]"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-[#E8D5CF] p-3.5 cursor-pointer">
                <div>
                  <p className="font-semibold text-[#49363A]">
                    Require Confirmation Dialogs
                  </p>
                  <p className="text-[#806C6D]">
                    Prompt for confirmation on Cashier approvals, KYC rejections, and Settlements.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={appForm.requireConfirmationDialogs}
                  onChange={(e) =>
                    setAppForm((a) => ({
                      ...a,
                      requireConfirmationDialogs: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#92505B]"
                />
              </label>
            </div>

            <div className="flex justify-end border-t border-[#E8D5CF] pt-4">
              <Button
                variant="primary"
                leftIcon={<Save className="h-4 w-4" />}
                onClick={() => {
                  updateAppConfig(appForm);
                  toast.success("Application settings saved.");
                }}
              >
                Save Application Settings
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={resetAllOpen}
        onClose={() => setResetAllOpen(false)}
        onConfirm={handleResetAllDemoData}
        tone="danger"
        title="Reset Demo Operational Data?"
        description="This restores demo transactions, logs, notifications, employees, and settings. Existing player registrations are kept."
        confirmLabel="Reset Demo Operations"
      />
    </div>
  );
}

export function SettingsView() {
  const settings = useSettingsStore((s) => s.settings);
  const hasHydrated = useSettingsStore((s) => s.hasHydrated);

  if (!hasHydrated) {
    return (
      <LoadingState
        title="Loading Club Settings"
        description="Restoring club configuration..."
      />
    );
  }

  return (
    <SettingsTabsContent
      key={JSON.stringify(settings)}
      initialSettings={settings}
    />
  );
}
