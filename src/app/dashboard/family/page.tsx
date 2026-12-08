"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  Copy,
  Landmark,
  Loader2,
  Mail,
  Plus,
  Shield,
  SlidersHorizontal,
  Trash2,
  UserMinus,
  Users,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { getKidsWalletDictionary } from "@/lib/i18n/kidsWalletDictionary";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { AdminKidsWalletPanel } from "@/components/kids-wallet/AdminKidsWalletPanel";
import { useToast } from "@/components/ui/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { SkeletonCards } from "@/components/ui/Skeleton";
import { Avatar } from "@/components/ui/Avatar";
import { DEFAULT_BANNER_URL } from "@/lib/constants";
import type { FamilyInvitation, FamilyRole } from "@/types/database";

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type BooleanModuleKey =
  | "show_calendar"
  | "show_family_feed"
  | "show_family_budget"
  | "show_quick_actions"
  | "kids_wallet_enabled";

export default function FamilyManagementPage() {
  const { language, t, formatDate } = useLanguage();
  const kw = useMemo(() => getKidsWalletDictionary(language), [language]);
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const {
    profile,
    activeFamily,
    members,
    moduleSettings,
    loadingFamilies,
    refreshFamilies,
    refreshMembers,
    updateModuleSettings,
    createFamily,
  } = useFamily();

  const [savingModuleKey, setSavingModuleKey] = useState<string | null>(null);

  // Rename active family (draft tracks edits for the active family without effect sync)
  const [draftFamilyName, setDraftFamilyName] = useState<{
    familyId: string;
    value: string;
  } | null>(null);
  const [savingName, setSavingName] = useState(false);

  const familyNameInput =
    draftFamilyName && draftFamilyName.familyId === activeFamily?.id
      ? draftFamilyName.value
      : (activeFamily?.name ?? "");

  // Banner upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  // Create new family group
  const [newFamilyName, setNewFamilyName] = useState("");
  const [creatingFamily, setCreatingFamily] = useState(false);

  // Invitations
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<FamilyRole>("member");
  const [sendingInvite, setSendingInvite] = useState(false);
  const [invitations, setInvitations] = useState<FamilyInvitation[]>([]);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);

  // Member actions
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  const loadInvitations = useCallback(async () => {
    await Promise.resolve();
    if (!activeFamily) {
      setInvitations([]);
      return;
    }
    setLoadingInvites(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from("family_invitations")
        .select("*")
        .eq("family_id", activeFamily.id)
        .order("created_at", { ascending: false });
      setInvitations((data as FamilyInvitation[]) ?? []);
    } finally {
      setLoadingInvites(false);
    }
  }, [activeFamily]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadInvitations();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInvitations]);

  const isCurrentUserAdmin = activeFamily?.role === "admin";

  const handleToggleModule = async (
    key: BooleanModuleKey,
    nextValue: boolean
  ) => {
    if (!isCurrentUserAdmin) return;
    setSavingModuleKey(key);
    try {
      await updateModuleSettings({ [key]: nextValue });
      showToast(t.family.modules.savedToast, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setSavingModuleKey(null);
    }
  };

  const handleCreateFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFamilyName.trim()) return;
    setCreatingFamily(true);
    try {
      await createFamily(newFamilyName);
      setNewFamilyName("");
      showToast(t.family.familyCreatedToast, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setCreatingFamily(false);
    }
  };

  const handleRenameFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFamily || !familyNameInput.trim()) return;
    setSavingName(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("families")
        .update({ name: familyNameInput.trim() })
        .eq("id", activeFamily.id);

      if (error) throw error;
      setDraftFamilyName(null);
      await refreshFamilies(activeFamily.id);
      showToast(t.family.renameSuccessToast, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setSavingName(false);
    }
  };

  const handleBannerFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !activeFamily) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      showToast(t.family.invalidImageError, "error");
      e.target.value = "";
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      showToast(t.family.imageTooLargeError, "error");
      e.target.value = "";
      return;
    }

    setUploadingBanner(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const safeExt = ext.replace(/[^a-z0-9]/g, "") || "jpg";
      const filePath = `${activeFamily.id}/spotlight-${Date.now()}.${safeExt}`;

      const { error: uploadError } = await supabase.storage
        .from("spotlight-banners")
        .upload(filePath, file, {
          cacheControl: "3600",
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from("spotlight-banners")
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from("families")
        .update({ spotlight_banner_url: publicUrlData.publicUrl })
        .eq("id", activeFamily.id);

      if (updateError) throw updateError;

      await refreshFamilies(activeFamily.id);
      showToast(t.family.bannerUpdatedToast, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setUploadingBanner(false);
      e.target.value = "";
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFamily || !inviteEmail.trim()) return;

    setSendingInvite(true);
    try {
      const response = await fetch("/api/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: activeFamily.id,
          email: inviteEmail.trim(),
          role: inviteRole,
          language,
        }),
      });

      const payload = (await response.json()) as {
        invitation?: FamilyInvitation;
        inviteUrl?: string;
        emailSent?: boolean;
        alreadyRegistered?: boolean;
        deliveryNote?: string | null;
        error?: string;
      };

      if (!response.ok) {
        showToast(payload.error || t.errors.generic, "error");
        return;
      }

      setInviteEmail("");
      setInviteRole("member");
      const generatedUrl =
        payload.inviteUrl ||
        (payload.invitation?.token
          ? `${
              process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
              window.location.origin
            }/invite/${payload.invitation.token}`
          : null);
      if (generatedUrl) {
        setLatestInviteUrl(generatedUrl);
      }
      await loadInvitations();

      if (payload.emailSent) {
        showToast(t.family.inviteSentToast, "success");
      } else {
        showToast(t.family.inviteCreatedNoEmailToast, "info");
      }
    } catch {
      showToast(t.errors.network, "error");
    } finally {
      setSendingInvite(false);
    }
  };

  const handleCopyInviteLink = async (invite: FamilyInvitation) => {
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      window.location.origin;
    const url = `${baseUrl}/invite/${invite.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(invite.id);
      showToast(t.common.copied, "success");
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast(url, "info");
    }
  };

  const handleExpireInvite = async (inviteId: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("family_invitations")
      .update({ status: "expired" })
      .eq("id", inviteId);

    if (error) {
      showToast(error.message, "error");
      return;
    }

    await loadInvitations();
    showToast(t.family.inviteRevokedToast, "success");
  };

  const handleToggleMemberRole = async (
    memberId: string,
    nextRole: FamilyRole
  ) => {
    setBusyMemberId(memberId);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("family_members")
        .update({ role: nextRole })
        .eq("id", memberId);

      if (error) throw error;
      await refreshMembers();
      showToast(t.family.roleUpdatedToast, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.family.deleteFamilyError,
        "error"
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRemoveMember = async (memberId: string, isSelf: boolean) => {
    const confirmed = await confirm({
      title: isSelf ? t.family.leaveFamily : t.family.removeMember,
      message: isSelf
        ? t.family.confirmLeaveFamily
        : t.family.confirmRemoveMember,
      confirmLabel: isSelf ? t.family.leaveFamily : t.family.removeMember,
      destructive: true,
    });
    if (!confirmed) return;

    setBusyMemberId(memberId);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("family_members")
        .delete()
        .eq("id", memberId);

      if (error) throw error;
      if (isSelf) {
        await refreshFamilies();
      } else {
        await refreshMembers();
      }
      showToast(t.family.memberRemovedToast, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.family.deleteFamilyError,
        "error"
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  if (loadingFamilies) {
    return <SkeletonCards count={2} />;
  }

  const handleCopyRawUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId("latest");
      showToast(t.common.copied, "success");
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast(t.errors.generic, "error");
    }
  };

  return (
    <div className="space-y-2.5 sm:space-y-4">
      {/* Compact Single-Row Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EAF2ED] text-[#2C4C3B]">
            <Users className="h-3.5 w-3.5" />
          </span>
          <h1 className="truncate font-display text-lg font-bold tracking-tight text-[#1A1816] sm:text-xl">
            {activeFamily ? activeFamily.name : t.family.title}
          </h1>
        </div>
        {activeFamily && (
          <div className="flex shrink-0 items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleBannerFileChange}
              className="hidden"
              id="spotlight-banner-file-input"
            />
            <button
              type="button"
              id="upload-spotlight-banner-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingBanner}
              className="btn-secondary px-2.5 py-1.5 text-xs"
            >
              {uploadingBanner ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2C4C3B]" />
              ) : (
                <Camera className="h-3.5 w-3.5 text-[#2C4C3B]" />
              )}
              <span>
                {uploadingBanner
                  ? t.family.uploadingBanner
                  : language === "es"
                    ? "Portada"
                    : "Banner"}
              </span>
            </button>
          </div>
        )}
      </div>

      {activeFamily && (
        <>
          {/* Primary Single-Screen Grid: Compact Member Roster + Instant Invite Generation */}
          <div className="grid gap-2.5 sm:gap-4 lg:grid-cols-12">
            {/* Compact Member Roster Cards */}
            <section className="surface-card rounded-2xl p-3 sm:p-4 lg:col-span-7">
              <div className="flex items-center justify-between gap-2 pb-2">
                <h2 className="font-display text-sm font-bold text-[#1A1816] sm:text-base">
                  {t.family.membersTitle} ({members.length})
                </h2>
                <span className="rounded-full bg-[#EAF2ED] px-2 py-0.5 text-[10.5px] font-semibold text-[#1F3A2C]">
                  {isCurrentUserAdmin ? t.common.admin : t.common.member}
                </span>
              </div>

              <ul className="space-y-1.5">
                {members.map((member) => {
                  const isSelf = member.user_id === profile.id;
                  const displayName =
                    member.profile?.full_name ||
                    member.profile?.email ||
                    t.common.unknownMember;
                  const isBusy = busyMemberId === member.id;

                  return (
                    <li
                      key={member.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-[#FAF8F5] px-2.5 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar
                          src={member.profile?.avatar_url}
                          name={displayName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-[#1A1816] sm:text-sm">
                              {displayName}
                            </p>
                            {isSelf && (
                              <span className="shrink-0 rounded-full bg-white px-1.5 py-0.5 text-[9.5px] font-semibold text-[#524D47] ring-1 ring-black/[0.06]">
                                {t.common.you}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-[#78726A]">
                            <span className="truncate">
                              {member.profile?.email}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">

                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                            member.role === "admin"
                              ? "bg-[#EAF2ED] text-[#1F3A2C]"
                              : "bg-white text-[#524D47] ring-1 ring-black/[0.06]"
                          }`}
                        >
                          {member.role === "admin" && (
                            <Shield className="h-2.5 w-2.5" />
                          )}
                          {member.role === "admin"
                            ? t.common.admin
                            : t.common.member}
                        </span>

                        {isCurrentUserAdmin && !isSelf && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleToggleMemberRole(
                                member.id,
                                member.role === "admin" ? "member" : "admin"
                              )
                            }
                            className="hidden rounded-lg border border-black/[0.09] bg-white px-2 py-1 text-[11px] font-medium text-[#524D47] transition hover:bg-[#F3EFE8] hover:text-[#1A1816] sm:inline-flex cursor-pointer disabled:opacity-50"
                          >
                            {member.role === "admin"
                              ? t.family.makeMember
                              : t.family.makeAdmin}
                          </button>
                        )}

                        {(isCurrentUserAdmin && !isSelf) ||
                        (isSelf && members.length > 1) ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleRemoveMember(member.id, isSelf)
                            }
                            title={
                              isSelf
                                ? t.family.leaveFamily
                                : t.family.removeMember
                            }
                            className="rounded-lg p-1 text-[#78726A] transition hover:bg-[#FDF5F3] hover:text-[#C45D3E] cursor-pointer disabled:opacity-50"
                          >
                            {isSelf ? (
                              <UserMinus className="h-3.5 w-3.5" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Instant Invite Generation + Copyable Link Fallback */}
            <section className="surface-card rounded-2xl p-3 sm:p-4 lg:col-span-5">
              <div className="flex items-center gap-2 pb-2">
                <Mail className="h-4 w-4 text-[#2C4C3B]" />
                <h2 className="font-display text-sm font-bold text-[#1A1816] sm:text-base">
                  {t.family.inviteTitle}
                </h2>
              </div>

              <form onSubmit={handleSendInvite} className="space-y-2">
                <input
                  id="invite-email-input"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder={t.family.emailPlaceholder}
                  aria-label={t.family.emailLabel}
                  className="input-base py-2"
                />

                <div className="grid grid-cols-2 gap-2">
                  <select
                    id="invite-role-select"
                    aria-label={t.family.roleLabel}
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as FamilyRole)
                    }
                    className="input-base py-2"
                  >
                    <option value="member">{t.common.member}</option>
                    <option value="admin">{t.common.admin}</option>
                  </select>

                  <button
                    type="submit"
                    id="send-invite-button"
                    disabled={sendingInvite || !inviteEmail.trim()}
                    className="btn-primary w-full py-2 text-xs sm:text-sm"
                  >
                    {sendingInvite ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>{t.family.sendingInvite}</span>
                      </>
                    ) : (
                      <>
                        <Mail className="h-3.5 w-3.5" />
                        <span>
                          {language === "es" ? "Invitar" : "Send Invite"}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Instant Copyable Invite Link Fallback Banner */}
              {latestInviteUrl && (
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#C6DAD0] bg-[#EAF2ED] px-2.5 py-2">
                  <span className="truncate text-[11px] font-medium text-[#1F3A2C]">
                    {latestInviteUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyRawUrl(latestInviteUrl)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[#1F3A2C] shadow-2xs transition hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    {copiedId === "latest" ? (
                      <>
                        <Check className="h-3 w-3 text-[#2C4C3B]" />
                        <span>{t.common.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 text-[#2C4C3B]" />
                        <span>{t.common.copyLink}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Pending & Recent Invitations */}
              <div className="mt-3 border-t border-black/[0.06] pt-2.5">
                <h3 className="text-[10.5px] font-bold tracking-[0.08em] text-[#78726A] uppercase">
                  {t.family.invitationsHistoryTitle}
                </h3>

                {loadingInvites ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="h-4 w-4 animate-spin text-[#78726A]" />
                  </div>
                ) : invitations.length === 0 ? (
                  <p className="mt-2 text-xs text-[#78726A]">
                    {t.family.noInvitations}
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {invitations.slice(0, 5).map((invite) => {
                      const statusStyle =
                        invite.status === "accepted"
                          ? "bg-[#EAF2ED] text-[#1F3A2C]"
                          : invite.status === "expired"
                            ? "bg-[#F3EFE8] text-[#78726A]"
                            : "bg-[#FAF4E6] text-[#855F1C]";

                      const statusLabel =
                        invite.status === "accepted"
                          ? t.family.statusAccepted
                          : invite.status === "expired"
                            ? t.family.statusExpired
                            : t.family.statusPending;

                      return (
                        <li
                          key={invite.id}
                          className="rounded-xl border border-black/[0.06] bg-[#FAF8F5] px-2.5 py-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-[#1A1816]">
                                {invite.invited_email}
                              </p>
                              <p className="text-[10.5px] text-[#78726A]">
                                {invite.role === "admin"
                                  ? t.common.admin
                                  : t.common.member}{" "}
                                · {formatDate(invite.created_at)}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusStyle}`}
                            >
                              {statusLabel}
                            </span>
                          </div>

                          {invite.status === "pending" && (
                            <div className="mt-1.5 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleCopyInviteLink(invite)}
                                className="inline-flex items-center gap-1 rounded-lg border border-black/[0.09] bg-white px-2 py-1 text-[11px] font-semibold text-[#1A1816] transition hover:bg-[#F3EFE8] cursor-pointer"
                              >
                                {copiedId === invite.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-[#2C4C3B]" />
                                    <span>{t.common.copied}</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3 text-[#78726A]" />
                                    <span>{t.common.copyLink}</span>
                                  </>
                                )}
                              </button>

                              {(isCurrentUserAdmin ||
                                invite.invited_by === profile.id) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleExpireInvite(invite.id)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#78726A] transition hover:bg-[#FDF5F3] hover:text-[#C45D3E] cursor-pointer"
                                >
                                  <XCircle className="h-3 w-3" />
                                  <span>{t.family.revokeInvite}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* Compact Spotlight Banner (desktop) & Single-Row Family Rename */}
          <section className="surface-card overflow-hidden rounded-2xl">
            <div className="relative hidden h-32 w-full bg-[#EAE4DB] sm:block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeFamily.spotlight_banner_url || DEFAULT_BANNER_URL}
                alt={activeFamily.name}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1A1816]/70 via-[#1A1816]/15 to-transparent" />
              <div className="absolute right-4 bottom-2.5 left-4 flex items-end justify-between gap-2 text-white">
                <p className="truncate font-display text-base font-bold">
                  {t.family.spotlightSectionTitle}
                </p>
                <span className="text-[11px] text-white/85">
                  {activeFamily.name}
                </span>
              </div>
            </div>

            <form
              onSubmit={handleRenameFamily}
              className="flex items-center gap-2 p-3 sm:p-4"
            >
              <input
                id="edit-family-name"
                type="text"
                required
                aria-label={t.family.familyNameLabel}
                value={familyNameInput}
                onChange={(e) =>
                  setDraftFamilyName({
                    familyId: activeFamily.id,
                    value: e.target.value,
                  })
                }
                className="input-base min-w-0 flex-1 py-2"
              />
              <button
                type="submit"
                disabled={
                  savingName ||
                  !familyNameInput.trim() ||
                  familyNameInput.trim() === activeFamily.name
                }
                className="btn-primary shrink-0 px-3 py-2 text-xs sm:text-sm"
              >
                {savingName ? t.common.saving : t.common.save}
              </button>
            </form>
          </section>

          {/* Admin-Only Household Modules (Kids' Stewardship Wallet & Mini-Loans) */}
          {isCurrentUserAdmin && (
            <section
              id="household-modules"
              className="surface-card rounded-2xl p-3 sm:p-4"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5">
                <div className="flex items-center gap-2">
                  <Landmark className="h-4 w-4 shrink-0 text-[#2C4C3B]" />
                  <h2 className="font-display text-sm font-bold text-[#1A1816] sm:text-base">
                    {kw.admin.householdModulesTitle}
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF2ED] px-2 py-0.5 text-[10.5px] font-semibold text-[#1F3A2C]">
                  <Shield className="h-3 w-3" />
                  {t.family.modules.adminOnlyBadge}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#1A1816] sm:text-sm">
                    {kw.admin.kidsWalletToggleTitle}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#78726A]">
                    {kw.admin.kidsWalletToggleDesc}
                  </p>
                </div>
                <button
                  type="button"
                  id="toggle-kids-wallet-module"
                  role="switch"
                  aria-checked={moduleSettings.kids_wallet_enabled}
                  aria-label={kw.admin.kidsWalletToggleTitle}
                  disabled={savingModuleKey === "kids_wallet_enabled"}
                  onClick={() =>
                    void handleToggleModule(
                      "kids_wallet_enabled",
                      !moduleSettings.kids_wallet_enabled
                    )
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition cursor-pointer disabled:opacity-60 ${
                    moduleSettings.kids_wallet_enabled
                      ? "bg-[#2C4C3B]"
                      : "bg-[#D5CDC1]"
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition ${
                      moduleSettings.kids_wallet_enabled
                        ? "translate-x-5.5"
                        : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {moduleSettings.kids_wallet_enabled && (
                <AdminKidsWalletPanel mode="full" />
              )}
            </section>
          )}

          {/* Admin-Only Module Visibility Controls */}
          {isCurrentUserAdmin && (
            <section
              id="module-visibility"
              className="surface-card rounded-2xl p-3 sm:p-4"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#2C4C3B]" />
                  <h2 className="font-display text-sm font-bold text-[#1A1816] sm:text-base">
                    {t.family.modules.title}
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF2ED] px-2 py-0.5 text-[10.5px] font-semibold text-[#1F3A2C]">
                  <Shield className="h-3 w-3" />
                  {t.family.modules.adminOnlyBadge}
                </span>
              </div>

              <div className="divide-y divide-black/[0.06]">
                {(
                  [
                    {
                      key: "show_calendar" as const,
                      title: t.family.modules.showCalendarTitle,
                      desc: t.family.modules.showCalendarDesc,
                      enabled: moduleSettings.show_calendar,
                    },
                    {
                      key: "show_family_feed" as const,
                      title: t.family.modules.showFeedTitle,
                      desc: t.family.modules.showFeedDesc,
                      enabled: moduleSettings.show_family_feed,
                    },
                    {
                      key: "show_family_budget" as const,
                      title: t.family.modules.showBudgetTitle,
                      desc: t.family.modules.showBudgetDesc,
                      enabled: moduleSettings.show_family_budget,
                    },
                    {
                      key: "show_quick_actions" as const,
                      title: t.family.modules.showQuickActionsTitle,
                      desc: t.family.modules.showQuickActionsDesc,
                      enabled: moduleSettings.show_quick_actions,
                    },
                  ] as const
                ).map((item) => {
                  const isSavingThis = savingModuleKey === item.key;
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1A1816] sm:text-sm">
                          {item.title}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-[#78726A]">
                          {item.desc}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.enabled}
                        aria-label={item.title}
                        disabled={isSavingThis}
                        onClick={() =>
                          void handleToggleModule(item.key, !item.enabled)
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition cursor-pointer disabled:opacity-60 ${
                          item.enabled ? "bg-[#2C4C3B]" : "bg-[#D5CDC1]"
                        }`}
                      >
                        <span
                          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition ${
                            item.enabled ? "translate-x-5.5" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Create New Family Group */}
      <section
        id="create-family"
        className="surface-card rounded-2xl p-3 sm:p-4"
      >
        <h2 className="font-display text-sm font-bold text-[#1A1816] sm:text-base">
          {t.family.createNewTitle}
        </h2>
        <form
          onSubmit={handleCreateFamily}
          className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <input
            id="new-family-name-input"
            type="text"
            required
            aria-label={t.family.familyNameLabel}
            value={newFamilyName}
            onChange={(e) => setNewFamilyName(e.target.value)}
            placeholder={t.family.familyNamePlaceholder}
            className="input-base flex-1 py-2"
          />
          <button
            type="submit"
            id="create-family-button"
            disabled={creatingFamily || !newFamilyName.trim()}
            className="btn-primary py-2 text-xs sm:shrink-0 sm:text-sm"
          >
            {creatingFamily ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{t.common.creating}</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                <span>{t.family.createFamilyButton}</span>
              </>
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
