"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckCircle2,
  Clock3,
  FileText,
  LogOut,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ClubLogo,
  Input,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import type { KycDocumentField, MemberKycApplication } from "@/types";
import { useAuthStore, useBrandingStore } from "@/store";
import { ProfilePhotoCapture } from "./ProfilePhotoCapture";
import { memberKycSchema, type MemberKycFormValues } from "./schemas";

const KYC_UPLOADS: {
  field: Exclude<KycDocumentField, "photo">;
  label: string;
  description: string;
}[] = [
  {
    field: "pan",
    label: "PAN card",
    description: "JPG, PNG, WEBP, or PDF",
  },
  {
    field: "aadhaar",
    label: "Aadhaar card",
    description: "JPG, PNG, WEBP, or PDF",
  },
  {
    field: "drivingLicense",
    label: "Driving licence",
    description: "JPG, PNG, WEBP, or PDF",
  },
  {
    field: "passport",
    label: "Passport",
    description: "JPG, PNG, WEBP, or PDF",
  },
];

async function compressKycImage(file: File) {
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 2200 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      image.close();
      return file;
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.84)
    );
    if (!blob) return file;
    const compressedName = `${
      file.name.replace(/\.[^.]+$/, "") || "kyc-upload"
    }.jpg`;
    return new File([blob], compressedName, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  }
}

export function MemberKycView() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const clubName = useBrandingStore((state) => state.clubName);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const logout = useAuthStore((state) => state.logout);
  const updateMemberKycStatus = useAuthStore(
    (state) => state.updateMemberKycStatus
  );
  const [application, setApplication] =
    React.useState<MemberKycApplication | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = React.useState<string | null>(
    null
  );
  const [isLoadingApplication, setIsLoadingApplication] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [selectedFiles, setSelectedFiles] = React.useState<
    Partial<Record<KycDocumentField, File>>
  >({});
  const [pendingProfilePhoto, setPendingProfilePhoto] = React.useState<
    File | undefined
  >(undefined);
  const [savingPhoto, setSavingPhoto] = React.useState(false);
  const [isVerifyingDocs, setIsVerifyingDocs] = React.useState(false);
  const [verifyStage, setVerifyStage] = React.useState<0 | 1 | 2>(0);
  const [activeUploadField, setActiveUploadField] = React.useState<
    Exclude<KycDocumentField, "photo"> | ""
  >("");
  const [fileError, setFileError] = React.useState("");
  const [isPreparingFile, setIsPreparingFile] = React.useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MemberKycFormValues>({
    resolver: zodResolver(memberKycSchema),
    defaultValues: { fullName: "", email: "", panNumber: "" },
  });

  React.useEffect(() => {
    if (!hasHydrated || user?.role !== "PLAYER") return;
    let active = true;

    void fetch("/api/member/kyc", { cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as {
          application?: MemberKycApplication | null;
          profilePhotoUrl?: string | null;
          error?: string;
        };
        if (!response.ok) throw new Error(result.error || "Could not load KYC.");
        if (!active) return;
        const nextApplication = result.application ?? null;
        setLoadError("");
        setApplication(nextApplication);
        setExistingPhotoUrl(
          result.profilePhotoUrl ?? nextApplication?.profilePhotoUrl ?? null
        );
        reset({
          fullName: nextApplication?.fullName ?? "",
          email: nextApplication?.email ?? user.email,
          panNumber: nextApplication?.panNumber ?? "",
        });
      })
      .catch((error: unknown) => {
        console.error("Could not load member KYC.", error);
        if (active) {
          setLoadError(
            "Your KYC status could not be loaded. Please refresh and try again."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingApplication(false);
      });

    return () => {
      active = false;
    };
  }, [hasHydrated, reset, user]);

  React.useEffect(() => {
    if (
      !hasHydrated ||
      user?.role !== "PLAYER" ||
      application?.status !== "PENDING_REVIEW"
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void fetch("/api/member/kyc", { cache: "no-store" })
        .then(async (response) => {
          const result = (await response.json()) as {
            application?: MemberKycApplication | null;
          };
          if (response.ok && result.application?.status === "APPROVED") {
            setApplication(result.application);
            updateMemberKycStatus("APPROVED", {
              fullName: result.application.fullName,
              email: result.application.email,
            });
            router.replace("/member-dashboard");
          }
        })
        .catch((error: unknown) =>
          console.error("Could not refresh KYC approval status.", error)
        );
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [
    application?.status,
    hasHydrated,
    router,
    updateMemberKycStatus,
    user?.role,
  ]);

  const handleLogout = async () => {
    const result = await logout();
    if (!result.success) {
      toast.error(result.error ?? "Sign out failed.");
      return;
    }
    router.replace("/member-login");
  };

  const handleSaveProfilePhoto = async () => {
    if (!pendingProfilePhoto) return;
    setSavingPhoto(true);
    try {
      const formData = new FormData();
      formData.set("photo", pendingProfilePhoto);
      const response = await fetch("/api/member/profile-photo", {
        method: "POST",
        body: formData,
      });
      const result = (await response.json()) as {
        profilePhotoUrl?: string;
        error?: string;
      };
      if (!response.ok || !result.profilePhotoUrl) {
        throw new Error(result.error || "Could not save profile photo.");
      }
      setExistingPhotoUrl(result.profilePhotoUrl);
      setPendingProfilePhoto(undefined);
      if (application?.status === "APPROVED") {
        updateMemberKycStatus("APPROVED", {
          fullName: application.fullName,
          email: application.email,
        });
        toast.success("Profile photo saved! You can now book a table.");
        router.replace("/member-dashboard?view=tables");
        return;
      }
      toast.success("Profile photo saved for door check-in.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not save profile photo."
      );
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleKycSubmit = async (values: MemberKycFormValues) => {
    if (!user || user.role !== "PLAYER") {
      toast.error(
        "Your member session could not be verified. Please sign in again."
      );
      return;
    }
    const idFields: KycDocumentField[] = [
      "pan",
      "aadhaar",
      "drivingLicense",
      "passport",
    ];
    const hasExistingId = idFields.some((field) =>
      Boolean(application?.documents?.[field])
    );
    const hasNewId = idFields.some((field) => Boolean(selectedFiles[field]));
    if (!hasExistingId && !hasNewId) {
      setFileError(
        "Add at least one ID document: PAN, Aadhaar, driving licence, or passport."
      );
      return;
    }
    const panNumber = (values.panNumber ?? "")
      .replace(/\s+/g, "")
      .toUpperCase();
    const panDocumentPresent = Boolean(
      selectedFiles.pan || application?.documents?.pan
    );
    if (panDocumentPresent && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNumber)) {
      setActiveUploadField("pan");
      setFileError("Enter the PAN number shown on your PAN card.");
      return;
    }
    if (isPreparingFile) return;
    try {
      const formData = new FormData();
      formData.set("fullName", values.fullName.trim());
      formData.set("email", values.email.trim());
      formData.set("panNumber", panNumber);
      for (const [field, file] of Object.entries(selectedFiles)) {
        if (file) formData.set(field, file);
      }
      const response = await fetch("/api/member/kyc", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as {
        application?: MemberKycApplication;
        error?: string;
      };
      if (!response.ok || !data.application) {
        throw new Error(data.error || "KYC submission failed.");
      }
      const submittedApplication = data.application;
      if (submittedApplication.profilePhotoUrl) {
        setExistingPhotoUrl(submittedApplication.profilePhotoUrl);
      }

      // Smooth verification progress screen before moving to Step 2 (Profile Photo)
      setIsVerifyingDocs(true);
      setVerifyStage(0);
      await new Promise((resolve) => window.setTimeout(resolve, 900));
      setVerifyStage(1);
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
      setVerifyStage(2);
      await new Promise((resolve) => window.setTimeout(resolve, 650));

      setApplication(submittedApplication);
      setIsVerifyingDocs(false);

      if (existingPhotoUrl || submittedApplication.profilePhotoUrl) {
        updateMemberKycStatus("APPROVED", {
          fullName: submittedApplication.fullName,
          email: submittedApplication.email,
        });
        toast.success("Identity verified! You can now book your table.");
        router.replace("/member-dashboard?view=tables");
      } else {
        toast.success("Document verified! Now add your profile photo to continue.");
      }
    } catch (error) {
      console.error("Could not submit member KYC.", error);
      toast.error(
        error instanceof Error ? error.message : "KYC could not be submitted."
      );
    }
  };

  if (!hasHydrated || !user || isLoadingApplication) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FFF8F0] p-6">
        <LoadingState
          title="Loading Member Verification"
          description="Checking your secure account and KYC status..."
          className="w-full max-w-md"
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh items-start justify-center bg-[#FFF8F0] px-3 py-6 sm:items-center sm:px-5 sm:py-8">
      <div className="w-full max-w-2xl space-y-5">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-xl border border-[#D9A0A8] bg-[#B76E79] text-white">
              <ClubLogo iconClassName="h-5 w-5 fill-current" />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#92505B]">
                {clubName}
              </p>
              <h1 className="text-lg font-semibold text-[#49363A] sm:text-xl">
                Member Registration &amp; Verification
              </h1>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<LogOut className="h-3.5 w-3.5" />}
            onClick={handleLogout}
          >
            Sign Out
          </Button>
        </header>

        {loadError && (
          <p
            role="alert"
            className="rounded-xl border border-[#E8C6BE] bg-[#FDF2F3] px-4 py-3 text-sm text-[#92505B]"
          >
            {loadError}
          </p>
        )}

        {isVerifyingDocs ? (
          <Card className="overflow-hidden rounded-2xl border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_12px_32px_-12px_rgba(146,80,91,0.18)]">
            <CardContent className="space-y-6 p-8 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F5EBDD] text-[#92505B]">
                {verifyStage === 2 ? (
                  <CheckCircle2 className="h-9 w-9 text-[#B76E79]" />
                ) : (
                  <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#E8C6BE] border-t-[#B76E79]" />
                )}
              </div>
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#49363A]">
                  {verifyStage === 0
                    ? "Uploading your document…"
                    : verifyStage === 1
                      ? "Verifying your identity…"
                      : "Identity Verified!"}
                </h2>
                <p className="mt-1 text-sm text-[#806C6D]">
                  {verifyStage === 2
                    ? "Almost done — next, add your profile photo to unlock table booking."
                    : "Please wait a moment while we verify your submitted document."}
                </p>
              </div>
              <div className="mx-auto max-w-xs space-y-2 text-left text-xs">
                {[
                  "Uploading ID document securely",
                  "Checking details & approving account",
                  "Ready for profile photo & table booking",
                ].map((label, idx) => (
                  <div
                    key={label}
                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 ${
                      verifyStage >= idx
                        ? "border-[#D9A0A8] bg-[#F5EBDD] text-[#92505B] font-semibold"
                        : "border-[#E8D5CF] bg-[#FFF8F0] text-[#A18B8C]"
                    }`}
                  >
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        verifyStage >= idx
                          ? "text-[#B76E79]"
                          : "text-[#D9A0A8]"
                      }`}
                    />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : application?.status === "APPROVED" && !existingPhotoUrl ? (
          <Card className="rounded-2xl border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_6px_24px_-6px_rgba(146,80,91,0.10)]">
            <CardHeader className="gap-2 border-[#E8D5CF]">
              <StatusBadge label="Document Verified" variant="success" />
              <CardTitle className="mt-2">
                Step 2: Add Your Profile Photo
              </CardTitle>
              <CardDescription>
                Upload a photo or capture a live camera photo for Reception door
                verification. Once saved, table booking unlocks right away.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 p-5">
              <ProfilePhotoCapture
                selectedFile={pendingProfilePhoto}
                existingPhotoUrl={existingPhotoUrl}
                onSelect={setPendingProfilePhoto}
              />
              <Button
                type="button"
                variant="primary"
                className="w-full"
                isLoading={savingPhoto}
                disabled={!pendingProfilePhoto}
                onClick={() => void handleSaveProfilePhoto()}
              >
                {pendingProfilePhoto
                  ? "Save Photo & Book a Table"
                  : "Upload or Capture a Photo to Continue"}
              </Button>
            </CardContent>
          </Card>
        ) : application?.status === "PENDING_REVIEW" ? (
          <Card className="rounded-2xl border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_6px_24px_-6px_rgba(146,80,91,0.10)]">
            <CardHeader className="gap-2 border-[#E8D5CF]">
              <StatusBadge label="Finishing Verification" variant="gold" />
              <CardTitle className="mt-2">Your document is uploaded</CardTitle>
              <CardDescription>
                Add your profile photo to unlock table booking.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 p-5">
              <ProfilePhotoCapture
                selectedFile={pendingProfilePhoto}
                existingPhotoUrl={existingPhotoUrl}
                onSelect={setPendingProfilePhoto}
              />
              {pendingProfilePhoto && (
                <Button
                  type="button"
                  variant="primary"
                  className="w-full"
                  isLoading={savingPhoto}
                  onClick={() => void handleSaveProfilePhoto()}
                >
                  Save Profile Photo
                </Button>
              )}
              <div className="flex items-start gap-2.5 text-xs text-[#806C6D]">
                <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-[#B76E79]" />
                <p>Checking status automatically for {application.fullName}.</p>
              </div>
            </CardContent>
          </Card>
        ) : application?.status === "APPROVED" ? (
          <Card className="rounded-2xl border-[#E8D5CF] bg-[#FFFCF8] shadow-sm">
            <CardHeader>
              <StatusBadge label="Verified & Photo Done" variant="success" />
              <CardTitle className="mt-2">You&apos;re ready to book a table!</CardTitle>
              <CardDescription>
                Your ID document and profile photo are both saved.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {existingPhotoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={existingPhotoUrl}
                  alt={application.fullName}
                  className="h-20 w-20 rounded-2xl border border-[#D9A0A8] object-cover"
                />
              )}
              <Button
                variant="primary"
                onClick={() => {
                  updateMemberKycStatus("APPROVED", {
                    fullName: application.fullName,
                    email: application.email,
                  });
                  router.replace("/member-dashboard?view=tables");
                }}
              >
                Continue to Book a Table
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="overflow-hidden rounded-2xl border-[#E8D5CF] bg-[#FFFCF8] shadow-[0_6px_24px_-6px_rgba(146,80,91,0.10)]">
            <CardHeader className="gap-2 border-[#E8D5CF]">
              <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl border border-[#E8C6BE] bg-[#F5EBDD] text-[#92505B]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <CardTitle className="text-base text-[#49363A] sm:text-lg">
                {application?.status === "REJECTED"
                  ? "Update your registration details"
                  : "Complete identity verification"}
              </CardTitle>
              <CardDescription className="max-w-xl text-sm text-[#806C6D]">
                Enter your name and email, then add one ID document. You can
                add your profile photo right after submitting KYC.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5 sm:p-6">
              {application?.status === "REJECTED" && (
                <div className="mb-4 rounded-xl border border-[#E8C6BE] bg-[#FDF2F3] px-3.5 py-3 text-xs text-[#92505B]">
                  Your previous application was not approved. Review the
                  information below and submit it again.
                </div>
              )}
              <form
                onSubmit={handleSubmit(handleKycSubmit)}
                className="space-y-5"
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Full name"
                    required
                    autoComplete="name"
                    placeholder="Name as shown on your ID"
                    error={errors.fullName?.message}
                    {...register("fullName")}
                  />
                  <Input
                    label="Email address"
                    required
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    error={errors.email?.message}
                    {...register("email")}
                  />
                </div>

                <section
                  aria-labelledby="kyc-documents-heading"
                  className="space-y-3 border-t border-[#E8D5CF] pt-4"
                >
                  <div>
                    <h2
                      id="kyc-documents-heading"
                      className="text-sm font-semibold text-[#49363A]"
                    >
                      Identity documents
                    </h2>
                    <p className="mt-1 text-xs leading-5 text-[#806C6D]">
                      Choose at least one ID document (PAN, Aadhaar, driving
                      licence, or passport).
                    </p>
                  </div>
                  {fileError && (
                    <p
                      role="alert"
                      className="rounded-lg border border-[#E8C6BE] bg-[#FDF2F3] px-3 py-2 text-xs text-[#92505B]"
                    >
                      {fileError}
                    </p>
                  )}
                  <label
                    className="block text-xs font-semibold text-[#49363A]"
                    htmlFor="kyc-document-type"
                  >
                    Document type
                    <select
                      id="kyc-document-type"
                      value={activeUploadField}
                      onChange={(event) =>
                        setActiveUploadField(
                          event.currentTarget.value as
                            | Exclude<KycDocumentField, "photo">
                            | ""
                        )
                      }
                      className="mt-1.5 min-h-11 w-full rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] px-3.5 text-sm font-normal text-[#49363A] outline-none transition focus:border-[#B76E79] focus:bg-[#FFFFFF] focus:ring-2 focus:ring-[#B76E79]/20"
                    >
                      <option value="">Choose an ID document to upload</option>
                      {KYC_UPLOADS.map((item) => (
                        <option key={item.field} value={item.field}>
                          {item.label}
                          {item.field === "pan" ? " (PAN number required)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>

                  {activeUploadField &&
                    (() => {
                      const item = KYC_UPLOADS.find(
                        (option) => option.field === activeUploadField
                      )!;
                      return (
                        <div className="space-y-3">
                          {item.field === "pan" && (
                            <Input
                              label="PAN number"
                              required={Boolean(
                                selectedFiles.pan || application?.documents?.pan
                              )}
                              type="text"
                              autoCapitalize="characters"
                              autoComplete="off"
                              maxLength={10}
                              placeholder="ABCDE1234F"
                              spellCheck={false}
                              helperText="Enter 5 letters, 4 digits, then 1 letter."
                              className="uppercase tracking-wider"
                              {...register("panNumber", {
                                setValueAs: (value: string) =>
                                  value.replace(/\s+/g, "").toUpperCase(),
                              })}
                            />
                          )}
                          <KycUploadField
                            label={item.label}
                            description={item.description}
                            file={selectedFiles[item.field]}
                            existing={application?.documents?.[item.field]}
                            onPreparingChange={setIsPreparingFile}
                            onChoose={(file) => {
                              setFileError("");
                              setSelectedFiles((previous) => ({
                                ...previous,
                                [item.field]: file,
                              }));
                            }}
                            onError={setFileError}
                          />
                        </div>
                      );
                    })()}

                  {KYC_UPLOADS.some(
                    (item) =>
                      selectedFiles[item.field] ||
                      application?.documents?.[item.field]
                  ) && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#49363A]">
                        Added ID documents
                      </p>
                      {KYC_UPLOADS.filter(
                        (item) =>
                          selectedFiles[item.field] ||
                          application?.documents?.[item.field]
                      ).map((item) => {
                        const selectedFile = selectedFiles[item.field];
                        const uploadedFile =
                          application?.documents?.[item.field];
                        return (
                          <div
                            key={item.field}
                            className="flex min-w-0 items-center gap-3 rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] px-3 py-2.5"
                          >
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#E8C6BE] bg-[#F5EBDD] text-[#92505B]">
                              <FileText className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-semibold text-[#49363A]">
                                {item.label}
                              </span>
                              <span className="block truncate text-[11px] text-[#806C6D]">
                                {selectedFile
                                  ? selectedFile.name
                                  : uploadedFile?.fileName}
                              </span>
                            </span>
                            {uploadedFile && !selectedFile && (
                              <a
                                className="shrink-0 text-xs font-semibold text-[#92505B] underline"
                                href={uploadedFile.url}
                              >
                                View
                              </a>
                            )}
                            {selectedFile && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedFiles((previous) => {
                                    const next = { ...previous };
                                    delete next[item.field];
                                    return next;
                                  })
                                }
                                aria-label={`Remove ${item.label}`}
                                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#806C6D] hover:bg-[#FDF2F3] hover:text-[#92505B] cursor-pointer"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <Button
                  type="submit"
                  variant="gold"
                  size="lg"
                  className="w-full"
                  isLoading={isSubmitting}
                  disabled={isPreparingFile}
                  leftIcon={<CheckCircle2 className="h-4 w-4" />}
                >
                  Submit for Verification
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function KycUploadField({
  label,
  description,
  file,
  existing,
  onChoose,
  onError,
  onPreparingChange,
}: {
  label: string;
  description: string;
  file?: File;
  existing?: { fileName: string; size: number; url: string };
  onChoose: (file: File) => void;
  onError: (message: string) => void;
  onPreparingChange: (preparing: boolean) => void;
}) {
  const inputId = React.useId();
  return (
    <div className="rounded-xl border border-[#E8D5CF] bg-[#FFF8F0] p-3">
      <label
        htmlFor={inputId}
        className="flex min-h-20 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-[#D9A0A8] bg-[#FFFCF8] px-3 py-3 transition hover:border-[#B76E79] hover:bg-[#F5EBDD]/50"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#E8C6BE] bg-[#F5EBDD] text-[#92505B]">
          <FileText className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-[#49363A]">
            {label}
          </span>
          <span className="mt-0.5 block text-[11px] leading-4 text-[#806C6D]">
            {file
              ? `${file.name} · ${formatUploadSize(file.size)}`
              : existing
                ? `Uploaded: ${existing.fileName}`
                : description}
          </span>
        </span>
        <UploadCloud className="h-4 w-4 shrink-0 text-[#92505B]" />
        <input
          id={inputId}
          className="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={async (event) => {
            const input = event.currentTarget;
            const next = event.currentTarget.files?.[0];
            if (!next) return;
            const image = ["image/jpeg", "image/png", "image/webp"].includes(
              next.type
            );
            if (!image && next.type !== "application/pdf") {
              onError(
                `Choose a JPG, PNG, WEBP, or PDF file for ${label}.`
              );
              input.value = "";
              return;
            }
            onError("");
            if (image) {
              onPreparingChange(true);
              try {
                onChoose(await compressKycImage(next));
              } finally {
                onPreparingChange(false);
              }
            } else onChoose(next);
            input.value = "";
          }}
        />
      </label>
      {existing && !file && (
        <a
          className="mt-2 inline-flex text-xs font-medium text-[#92505B] underline-offset-2 hover:underline"
          href={existing.url}
        >
          Download uploaded file · {(existing.size / (1024 * 1024)).toFixed(2)}{" "}
          MB
        </a>
      )}
    </div>
  );
}

function formatUploadSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
