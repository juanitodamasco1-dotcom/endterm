"use client";

import React, { useState } from "react";
import { fmtDate, fullName } from "@/lib/utils";
import { useFastSearch } from "@/lib/search";
import { RegistrarClub } from "@/types/registrar";
import { LoadingButton, SearchInput } from "@/components/Loading";

const CLUB_SEARCH_FIELDS = (c: RegistrarClub): unknown[] => [
  c.name,
  c.category,
  c.id,
  fullName(c.adviserFirstName, c.adviserMiddleName, c.adviserLastName, c.adviserExtName),
  c.adviserEmail,
  fullName(
    c.presidentFirstName,
    c.presidentMiddleName,
    c.presidentLastName,
    c.presidentExtName
  ),
  c.presidentEmail,
  c.status,
];

interface RegistrarClubsViewProps {
  clubs: RegistrarClub[];
  onToggleClub: (club: RegistrarClub) => void;
}

export function RegistrarClubsView({
  clubs,
  onToggleClub,
}: RegistrarClubsViewProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const { results: searched, isSearching } = useFastSearch(
    clubs,
    CLUB_SEARCH_FIELDS,
    search
  );

  const rows = searched.filter(c => (statusFilter === "all" || c.status === statusFilter) && (categoryFilter === "all" || c.category === categoryFilter));
  const handleToggle = async (c: RegistrarClub) => {
    setTogglingId(c.id);
    await new Promise((r) => setTimeout(r, 350));
    onToggleClub(c);
    setTogglingId(null);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Clubs Registry</h1>
          <p>All officially approved clubs and their current standing.</p>
        </div>
        <div className="head-actions"><strong>{clubs.length} clubs / {clubs.filter(c => c.status === "active").length} active</strong></div>
      </div>

      <div className="search-bar list-toolbar">
        <SearchInput
          id="clubSearch"
          value={search}
          onChange={setSearch}
          placeholder="Search clubs…"
          isSearching={isSearching}
          count={rows.length}
        />
        <div className="compact-filters">
          <span role="status">{rows.length} of {clubs.length} clubs</span>
          <label>Status<select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option>
          </select></label>
          <label>Category<select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="all">All categories</option>
            {Array.from(new Set(clubs.map(c => c.category))).sort().map(c => <option key={c} value={c}>{c}</option>)}
          </select></label>
          <button type="button" className="btn small" onClick={() => { setSearch(""); setStatusFilter("all"); setCategoryFilter("all"); }}>Reset</button>
        </div>

      </div>

      <div className="card">
        <p className="card-sub">{rows.length} of {clubs.length} clubs displayed</p>
        <div className={`table-wrap${isSearching ? " is-stale" : ""}`}>
          {!rows.length ? (
            <div className="empty">
              <div className="big">No matching clubs</div>
              <div>Try changing or resetting the filters.</div>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Club</th>
                  <th>Category</th>
                  <th>Adviser</th>
                  <th>Approved</th>
                  <th>Members</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{c.category}</td>
                    <td>
                      {fullName(
                        c.adviserFirstName,
                        c.adviserMiddleName,
                        c.adviserLastName,
                        c.adviserExtName
                      )}
                    </td>
                    <td>{fmtDate((c.approvedAt || "").slice(0, 10))}</td>
                    <td>{c.members == null ? "—" : c.members}</td>
                    <td>
                      <span className={`badge ${c.status}`}>{c.status}</span>
                    </td>
                    <td>
                      <div className="row-actions">
                        <LoadingButton
                          className="btn small"
                          onClick={() => handleToggle(c)}
                          loading={togglingId === c.id}
                          loadingText={c.status === "active" ? "Suspending…" : "Updating…"}
                        >
                          {c.status === "active" ? "Suspend" : "Reactivate"}
                        </LoadingButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
