"use client";

import { readFormDraft, saveFormDraft } from "@/lib/formDraft";
import React, { useEffect, useState } from "react";
import { ROLES, YEAR_LEVELS } from "@/lib/constants";
import { fmtDate, fullName, isEmail, normalizeEmail, todayStr, uid } from "@/lib/utils";
import { useFastSearch } from "@/lib/search";
import { recordAuditLog } from "@/lib/auditLog";
import { Club, Member } from "@/types/club";
import { ChangePassword } from "@/components/ChangePassword";
import { Modal } from "@/components/Modal";
import { ConfirmModal } from "@/components/ConfirmModal";
import { LoadingButton, SearchInput, useAsyncAction } from "@/components/Loading";
import { PersonFields, PersonValue } from "@/components/PersonFields";
import { useToast } from "@/components/ToastProvider";

const MEMBER_SEARCH_FIELDS = (m: Member): unknown[] => [
  fullName(m.firstName, m.middleName, m.lastName, m.extName),
  m.firstName,
  m.middleName,
  m.lastName,
  m.program,
  m.role,
  m.year,
  m.email,
];

interface SettingsViewProps {
  club: Club;
  onUpdateClub: (next: Club) => void;
}

export function SettingsView({ club, onUpdateClub }: SettingsViewProps) {
  const { toast } = useToast();
  const draftKey = "member-draft:" + club.account.application.adviserEmail;
  const [draft] = useState(() => readFormDraft(draftKey, ["firstName","middleName","lastName","extName","program","year","role","editingMemberId"]));
  const clubName = club.account.application.clubName;

  const [brandTitleInput, setBrandTitleInput] = useState(club.branding?.title || "");
  const [brandSubInput, setBrandSubInput] = useState(club.branding?.sub || "");

  const [memberSearch, setMemberSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(!!draft);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(draft?.editingMemberId || null);
  const [person, setPerson] = useState<PersonValue>({
    firstName: draft?.firstName || "",
    middleName: draft?.middleName || "",
    lastName: draft?.lastName || "",
    extName: draft?.extName || "",
    email: "",
  });
  const [program, setProgram] = useState(draft?.program || "");
  const [catalog, setCatalog] = useState<{
    colleges: string[];
    courses: { id: string; name: string; college: string | null }[];
  } | null>(null);
  const [college, setCollege] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/public/catalog", { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!controller.signal.aborted) setCatalog(data); })
      .catch(() => { if (!controller.signal.aborted) setCatalog(null); });
    return () => controller.abort();
  }, []);
  const [year, setYear] = useState(draft?.year || YEAR_LEVELS[0]);
  const [role, setRole] = useState(draft?.role || ROLES[ROLES.length - 1]);
  useEffect(() => {
    saveFormDraft(draftKey, modalOpen ? { firstName: person.firstName, middleName: person.middleName,
      lastName: person.lastName, extName: person.extName, program, year, role, editingMemberId: editingMemberId || "" } : null);
  }, [draftKey, modalOpen, person, program, year, role, editingMemberId]);


  const handleSaveBrand = () => {
    onUpdateClub({
      ...club,
      branding: {
        title: brandTitleInput.trim(),
        sub: brandSubInput.trim(),
      },
    });
    toast("Names updated.");
  };

  const handleResetBrand = () => {
    setBrandTitleInput("");
    setBrandSubInput("");
    onUpdateClub({
      ...club,
      branding: { title: "", sub: "" },
    });
    toast("Names reset to default.");
  };

  const openMemberModal = (m: Member | null) => {
    if (m) {
      setEditingMemberId(m.id);
      setPerson({
        firstName: m.firstName,
        middleName: m.middleName,
        lastName: m.lastName,
        extName: m.extName,
        email: m.email,
      });
      setProgram(m.program);
      setYear(m.year);
      setRole(m.role);
    } else {
      setEditingMemberId(null);
      setPerson({
        firstName: "",
        middleName: "",
        lastName: "",
        extName: "",
        email: "",
      });
      setProgram("");
      setYear(YEAR_LEVELS[0]);
      setRole(ROLES[ROLES.length - 1]);
    }
    setCollege("");
    setModalOpen(true);
  };

  const handleSaveMember = () => {
    const firstName = person.firstName.trim();
    const lastName = person.lastName.trim();
    const email = normalizeEmail(person.email);
    if (!firstName || !lastName) {
      toast("First and last name are required.", true);
      return;
    }
    if (email && !isEmail(email)) {
      toast("Enter a valid email.", true);
      return;
    }
    if (draft && editingMemberId && !email && club.members.find(m => m.id === editingMemberId)?.email) {
      toast("Re-enter the member email before saving the recovered form.", true);
      return;
    }
    const data = {
      firstName,
      middleName: person.middleName.trim(),
      lastName,
      extName: person.extName.trim(),
      email,
      program: program.trim(),
      year: year || YEAR_LEVELS[0],
      role: role || ROLES[ROLES.length - 1],
    };

    let nextMembers: Member[];
    const actor = club.account.application.adviserEmail;
    const clubId = club.account.officialClubId || club.account.application.appId;
    const clubTitle = club.account.application.clubName;
    if (editingMemberId) {
      nextMembers = club.members.map((m) =>
        m.id === editingMemberId ? { ...m, ...data } : m
      );
      toast("Member updated.");
      void recordAuditLog({
        actor,
        actorRole: "club_officer",
        console: "Club Console",
        clubId,
        clubName: clubTitle,
        action: "MEMBER_EDITED",
        targetType: "member",
        targetId: editingMemberId,
        result: "success",
        summary: `Updated member "${firstName} ${lastName}" (${data.role}).`,
        details: { email: data.email, role: data.role, program: data.program },
      });
    } else {
      const newId = uid("MEM");
      nextMembers = [
        ...club.members,
        { id: newId, joinedAt: todayStr(), ...data },
      ];
      toast("Member added.");
      void recordAuditLog({
        actor,
        actorRole: "club_officer",
        console: "Club Console",
        clubId,
        clubName: clubTitle,
        action: "MEMBER_ADDED",
        targetType: "member",
        targetId: newId,
        result: "success",
        summary: `Added member "${firstName} ${lastName}" (${data.role}).`,
        details: { email: data.email, role: data.role, program: data.program },
      });
    }
    onUpdateClub({ ...club, members: nextMembers });
    setModalOpen(false);
  };

  const [pendingDeleteMemberId, setPendingDeleteMemberId] = useState<string | null>(
    null
  );

  const handleDeleteMember = (id: string) => {
    setPendingDeleteMemberId(id);
  };

  const confirmDeleteMember = () => {
    if (!pendingDeleteMemberId) return;
    const removed = club.members.find((m) => m.id === pendingDeleteMemberId);
    onUpdateClub({
      ...club,
      members: club.members.filter((m) => m.id !== pendingDeleteMemberId),
    });
    void recordAuditLog({
      actor: club.account.application.adviserEmail,
      actorRole: "club_officer",
      console: "Club Console",
      clubId: club.account.officialClubId || club.account.application.appId,
      clubName: club.account.application.clubName,
      action: "MEMBER_DELETED",
      targetType: "member",
      targetId: pendingDeleteMemberId,
      result: "success",
      summary: `Removed member "${removed ? `${removed.firstName} ${removed.lastName}` : pendingDeleteMemberId}".`,
      details: { email: removed?.email || null, role: removed?.role || null },
    });
    setPendingDeleteMemberId(null);
    toast("Member removed.");
  };

  const [roleFilter, setRoleFilter] = useState("all");
  const [programFilter, setProgramFilter] = useState("all");
  const { results: searchedMembers, isSearching } = useFastSearch(
    club.members,
    MEMBER_SEARCH_FIELDS,
    memberSearch
  );

  const filteredMembers = searchedMembers.filter(m =>
    (roleFilter === "all" || m.role === roleFilter) && (programFilter === "all" || m.program === programFilter));

  const [runSaveMember, savingMember] = useAsyncAction(handleSaveMember, 400);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Manage your password and club members.</p>
        </div>
        <div className="head-actions" />
      </div>

      <ChangePassword email={club.account.application.adviserEmail} />

      <div
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: "12px",
          marginBottom: "10px",
        }}
      >
        <div>
          <h3 className="card-title" style={{ margin: 0 }}>
            Members
          </h3>
          <p className="card-sub" style={{ margin: "2px 0 0" }}>
            Your club&apos;s roster.
          </p>
        </div>
        <button
          type="button"
          className="btn primary"
          onClick={() => openMemberModal(null)}
        >
          Add member
        </button>
      </div>

      <div className="search-bar list-toolbar">
        <SearchInput
          id="memberSearch"
          value={memberSearch}
          onChange={setMemberSearch}
          placeholder="Search by name or program…"
          isSearching={isSearching}
          count={filteredMembers.length}
        />
        <div className="compact-filters">
          <span role="status">{filteredMembers.length} of {club.members.length} members</span>
          <label>Role<select value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
            <option value="all">All roles</option>
            {Array.from(new Set(club.members.map(m => m.role).filter(Boolean))).sort().map(r => <option key={r} value={r}>{r}</option>)}
          </select></label>
          <label>Program<select value={programFilter} onChange={e => setProgramFilter(e.target.value)}>
            <option value="all">All programs</option>
            {Array.from(new Set(club.members.map(m => m.program).filter(Boolean))).sort().map(p => <option key={p} value={p}>{p}</option>)}
          </select></label>
          <button type="button" className="btn small" onClick={() => { setMemberSearch(""); setRoleFilter("all"); setProgramFilter("all"); }}>Reset</button>
        </div>
      </div>

      <div className="card">
        <div className={`table-wrap${isSearching ? " is-stale" : ""}`}>
          {!filteredMembers.length ? (
            <div className="empty">
              <div className="big">No matching members</div>
              <div>Try changing the filters or add a member.</div>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Program</th>
                  <th>Year</th>
                  <th>Role</th>
                  <th>Email</th>
                  <th>Joined</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((m) => (
                  <tr key={m.id}>
                    <td>{fullName(m.firstName, m.middleName, m.lastName, m.extName)}</td>
                    <td>{m.program}</td>
                    <td>{m.year}</td>
                    <td>{m.role}</td>
                    <td>{m.email}</td>
                    <td>{fmtDate(m.joinedAt)}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn small"
                          onClick={() => openMemberModal(m)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn small danger"
                          onClick={() => handleDeleteMember(m.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)}>
        <h2>{editingMemberId ? "Edit member" : "Add member"}</h2>
        <PersonFields
          prefix="m"
          label="Member"
          required
          value={person}
          onChange={setPerson}
        />
        <div className="field-row">
          <div className="field">
            {!!catalog?.colleges.length && (
              <>
                <label htmlFor="mCollege">Filter programs by college</label>
                <select id="mCollege" value={college} onChange={e => setCollege(e.target.value)}>
                  <option value="">All colleges</option>
                  {catalog.colleges.map(name => <option key={name}>{name}</option>)}
                </select>
              </>
            )}
            <label htmlFor="mProgram">Program</label>
            <input
              id="mProgram"
              list="jdjs-programs"
              value={program}
              onChange={(e) => setProgram(e.target.value)}
            />
            <datalist id="jdjs-programs">
              {catalog?.courses.filter(course => !college || course.college === college)
                .map(course => <option key={course.id} value={course.name}>{course.college}</option>)}
            </datalist>
          </div>
          <div className="field">
            <label htmlFor="mYear">Year level</label>
            <select
              id="mYear"
              value={year}
              onChange={(e) => setYear(e.target.value)}
            >
              {YEAR_LEVELS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="mRole">Role</label>
          <select id="mRole" value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => setModalOpen(false)}
          >
            Cancel
          </button>
          <LoadingButton
            className="btn primary"
            onClick={() => runSaveMember()}
            loading={savingMember}
            loadingText="Saving…"
          >
            Save
          </LoadingButton>
        </div>
      </Modal>
      <ConfirmModal
        open={Boolean(pendingDeleteMemberId)}
        title="Remove member?"
        message="Remove this member from your club roster? This action cannot be undone."
        confirmLabel="Remove member"
        danger
        onConfirm={confirmDeleteMember}
        onCancel={() => setPendingDeleteMemberId(null)}
      />
    </>
  );
}
