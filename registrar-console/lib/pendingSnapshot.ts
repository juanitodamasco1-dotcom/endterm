import type { SharedDb } from "@/types/club";

/** Keep the recovery queue proportional to the edit rather than all history. */
export function pendingSnapshot(before: SharedDb, after: SharedDb) {
  const email = (club: SharedDb["clubs"][number]) => club.account.application.adviserEmail;
  const oldClubs = new Map(before.clubs.map(club => [email(club),club]));
  const newClubs = new Map(after.clubs.map(club => [email(club),club]));
  const changed = new Set([...oldClubs.keys(),...newClubs.keys()].filter(key => {
    const oldClub=oldClubs.get(key), newClub=newClubs.get(key);
    const id=newClub?.account.officialClubId || oldClub?.account.officialClubId;
    return JSON.stringify(oldClub)!==JSON.stringify(newClub) || (id && before.standing?.[id]!==after.standing?.[id]);
  }));
  const oldAnnouncements = new Map((before.announcements || []).map(item => [item.id,item]));
  const newAnnouncements = new Map((after.announcements || []).map(item => [item.id,item]));
  const changedAnnouncements = new Set([...oldAnnouncements.keys(),...newAnnouncements.keys()].filter(id => JSON.stringify(oldAnnouncements.get(id))!==JSON.stringify(newAnnouncements.get(id))));
  function subset(db: SharedDb): SharedDb {
    const clubs=db.clubs.filter(club => changed.has(email(club)));
    const ids=new Set(clubs.map(club => club.account.officialClubId));
    return { clubs, standing:Object.fromEntries(Object.entries(db.standing || {}).filter(([id]) => ids.has(id))),
      announcements:(db.announcements || []).filter(item => changedAnnouncements.has(item.id)) };
  }
  return { before:subset(before), after:subset(after) };
}
