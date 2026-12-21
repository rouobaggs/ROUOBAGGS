"use client";

import { useMemo, useState } from "react";
import { ROLE_LABELS, type AdminRole } from "@/lib/admin/types";
import {
  Badge,
  Card,
  Empty,
  Field,
  Icon,
  Loading,
  Modal,
  Notice,
  SearchBox,
  Stat,
  api,
  dateShort,
  dateTime,
  errorText,
  timeAgo,
  useApi,
} from "@/components/admin/ui";

type AdminRow = {
  id: string;
  name: string;
  email: string;
  adminRole: AdminRole;
  blocked: boolean;
  createdAt: string;
};

type Profile = {
  id: string;
  name: string;
  email: string;
  adminRole: AdminRole;
  blocked: boolean;
  createdAt: string;
};

type Login = { id: string; at: string; email: string; role: string; ok: boolean; ip: string };
type Activity = { id: string; at: string; actor: string; action: string; target: string };

type Payload = {
  profile: Profile;
  canManage: boolean;
  roles: Record<AdminRole, string[]>;
  roleLabels: Record<AdminRole, string>;
  failedLogins24h: number;
  team: AdminRow[] | null;
  logins: Login[] | null;
  activity: Activity[] | null;
  totals: { admins: number; active: number; blocked: number } | null;
};

const ROLE_BLURB: Record<AdminRole, string> = {
  OWNER: "Everything, including finance, offers, settings and the admin team.",
  MANAGER: "Catalogue, orders, customers, content, offers, support and AI search. No finance or settings.",
  SUPPORT: "Orders, customers and the support inbox only.",
};

const ROLE_OPTIONS: AdminRole[] = ["OWNER", "MANAGER", "SUPPORT"];

const permissionLabels: Record<string, string> = {
  dashboard: "Dashboard",
  products: "Products",
  categories: "Categories",
  sellers: "Sellers",
  orders: "Orders",
  customers: "Customers",
  content: "Content",
  marketing: "Offers",
  support: "Support",
  finance: "Finance",
  settings: "Settings",
  search: "AI search",
};

type Flash = { kind: "ok" | "error"; text: string } | null;

export default function Settings({ accountOnly = false }: { accountOnly?: boolean }) {
  const { data, error, loading, reload } = useApi<Payload>("/api/admin/settings");
  const manage = !accountOnly && Boolean(data?.canManage);
  const tabs = useMemo<readonly ("profile" | "security" | "team" | "activity")[]>(
    () =>
      manage
        ? ["profile", "security", "team", "activity"]
        : ["profile", "security"],
    [manage],
  );
  const [tab, setTab] = useState<"profile" | "security" | "team" | "activity">("profile");
  const [flash, setFlash] = useState<Flash>(null);
  const [busy, setBusy] = useState(false);

  // Profile form value is derived from the server copy until the user edits it,
  // so no effect has to copy fetched data into state.
  const [name, setName] = useState<string | null>(null);

  // Password
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  // Team
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ name: "", email: "", password: "", adminRole: "MANAGER" as AdminRole });
  const [resetTarget, setResetTarget] = useState<AdminRow | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [rowBusy, setRowBusy] = useState("");
  const [teamQuery, setTeamQuery] = useState("");

  // Login history
  const [loginFilter, setLoginFilter] = useState<"admin" | "failed" | "all">("admin");

  if (loading && !data) return <Loading label="Loading security settings" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;
  if (!data) return null;

  // A role without the settings permission only gets the account tabs; deriving
  // the active tab avoids a state write during render.
  const activeTab = tabs.includes(tab) ? tab : "profile";
  const profile = data.profile;
  const nameValue = name ?? profile.name;
  const team = data.team || [];
  const logins = data.logins || [];
  const activity = data.activity || [];

  const teamRows = team.filter(member => {
    const term = teamQuery.trim().toLowerCase();
    if (!term) return true;
    return `${member.name} ${member.email}`.toLowerCase().includes(term);
  });

  const loginRows = logins.filter(entry => {
    if (loginFilter === "failed" && entry.ok) return false;
    if (loginFilter === "admin" && entry.role !== "ADMIN") return false;
    return true;
  });

  async function saveProfile() {
    // The input shows the server name until it is edited, so validation and the
    // request both use the resolved value rather than the edit buffer.
    if (!nameValue || nameValue.trim().length < 2) {
      setFlash({ kind: "error", text: "Enter a name with at least 2 characters." });
      return;
    }
    setBusy(true);
    try {
      await api("/api/admin/settings", { method: "PATCH", json: { name: nameValue.trim() } });
      setName(null);
      setFlash({ kind: "ok", text: "Your name has been updated. The sidebar shows it immediately." });
      await reload();
    } catch (cause) {
      setFlash({ kind: "error", text: errorText(cause) });
    } finally {
      setBusy(false);
    }
  }

  async function changePassword() {
    setFlash(null);
    if (next.length < 8) {
      setFlash({ kind: "error", text: "Use at least 8 characters for your new password." });
      return;
    }
    if (next !== confirm) {
      setFlash({ kind: "error", text: "The two new passwords do not match." });
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ message: string }>("/api/admin/settings", {
        method: "POST",
        json: { action: "change_password", currentPassword: current, newPassword: next },
      });
      setCurrent("");
      setNext("");
      setConfirm("");
      setFlash({ kind: "ok", text: result.message });
      await reload();
    } catch (cause) {
      setFlash({ kind: "error", text: errorText(cause) });
    } finally {
      setBusy(false);
    }
  }

  async function signOutOthers() {
    if (!window.confirm("Sign out every other browser and device signed in to your account? This one stays signed in.")) return;
    setBusy(true);
    try {
      const result = await api<{ message: string }>("/api/admin/settings", {
        method: "POST",
        json: { action: "revoke_sessions" },
      });
      setFlash({ kind: "ok", text: result.message });
    } catch (cause) {
      setFlash({ kind: "error", text: errorText(cause) });
    } finally {
      setBusy(false);
    }
  }

  async function run(body: Record<string, unknown>, success: string, key = "") {
    setRowBusy(key || "pending");
    try {
      const result = await api<{ message?: string }>("/api/admin/settings", { method: "POST", json: body });
      setFlash({ kind: "ok", text: result.message || success });
      await reload();
      return true;
    } catch (cause) {
      setFlash({ kind: "error", text: errorText(cause) });
      return false;
    } finally {
      setRowBusy("");
    }
  }

  async function createAdmin() {
    const ok = await run(
      {
        action: "create_admin",
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        password: createForm.password,
        adminRole: createForm.adminRole,
      },
      "Admin account created.",
      "create",
    );
    if (ok) {
      setCreateOpen(false);
      setCreateForm({ name: "", email: "", password: "", adminRole: "MANAGER" });
    }
  }

  async function setRole(member: AdminRow, role: AdminRole) {
    if (role === member.adminRole) return;
    if (member.adminRole === "OWNER" && !window.confirm(`Remove Owner access from ${member.email}?`)) return;
    await run({ action: "set_role", email: member.email, adminRole: role }, `${member.email} updated.`, member.id);
  }

  async function toggleBlock(member: AdminRow) {
    const verb = member.blocked ? "unblock" : "block";
    if (!window.confirm(`Are you sure you want to ${verb} ${member.email}?`)) return;
    await run(
      { action: "set_blocked", email: member.email, blocked: !member.blocked },
      `${member.email} updated.`,
      member.id,
    );
  }

  async function resetAdminPassword() {
    if (!resetTarget) return;
    const ok = await run(
      { action: "reset_password", email: resetTarget.email, password: resetPassword },
      "Password reset.",
      "reset",
    );
    if (ok) {
      setResetTarget(null);
      setResetPassword("");
    }
  }

  const tabLabel = (value: string) =>
    value === "profile" ? "Profile" : value === "security" ? "Password & sessions" : value === "team" ? "Admin team" : "Audit log";

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          {manage
            ? "Your account, the admin team and a record of what changed. Roles are enforced on every API, not just in this screen."
            : `Your ${ROLE_LABELS[profile.adminRole].toLowerCase()} account: update your name, change your password and manage signed-in devices.`}
        </p>
        <div className="adm-page-actions">
          <Badge tone={profile.blocked ? "bad" : "good"}>{profile.blocked ? "Account blocked" : ROLE_LABELS[profile.adminRole]}</Badge>
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>
      </div>

      {flash ? <Notice kind={flash.kind}>{flash.text}</Notice> : null}

      <div className="adm-stats">
        <Stat label="Signed in as" value={ROLE_LABELS[profile.adminRole]} icon="shield" foot={profile.email} />
        <Stat
          label="Failed sign-ins (24h)"
          value={data.failedLogins24h}
          icon="alert"
          foot={data.failedLogins24h ? "Review the audit log below" : "No failed attempts today"}
        />
        {manage ? (
          <>
            <Stat label="Active admins" value={data.totals?.active || 0} icon="users" foot={`${data.totals?.admins || 0} accounts in total`} />
            <Stat label="Blocked" value={data.totals?.blocked || 0} icon="lock" foot="Cannot sign in or reuse a session" />
          </>
        ) : (
          <Stat label="Password" value="Protected" icon="lock" foot="scrypt hash · session cookie is httpOnly" />
        )}
      </div>

      <div className="adm-toolbar">
        <div className="adm-tabs">
          {tabs.map(value => (
            <button key={value} type="button" className={`adm-tab ${activeTab === value ? "is-active" : ""}`} onClick={() => setTab(value)}>
              {tabLabel(value)}
            </button>
          ))}
        </div>
      </div>

      {activeTab === "profile" ? (
        <div className="adm-grid-2">
          <Card title="Your profile" subtitle="Shown on activity entries and the sidebar">
            <div className="adm-form-grid">
              <Field label="Full name" span>
                <input
                  className="adm-input"
                  value={nameValue}
                  onChange={event => setName(event.target.value)}
                  maxLength={80}
                  autoComplete="name"
                />
              </Field>
              <Field label="Email address" hint="The sign-in address cannot be changed here.">
                <input className="adm-input" value={profile.email} readOnly aria-readonly="true" />
              </Field>
              <Field label="Role">
                <input className="adm-input" value={ROLE_LABELS[profile.adminRole]} readOnly aria-readonly="true" />
              </Field>
            </div>
            <div className="adm-inline" style={{ marginTop: 14 }}>
              <span className="adm-mini">Account created {profile.createdAt ? dateShort(profile.createdAt) : "—"}</span>
              <button type="button" className="adm-btn" style={{ marginLeft: "auto" }} onClick={() => void saveProfile()} disabled={busy}>
                {busy ? "Saving…" : "Save profile"}
              </button>
            </div>
          </Card>

          <Card title="What this role can do" subtitle={`${ROLE_LABELS[profile.adminRole]} permissions`}>
            <p className="adm-hint" style={{ marginTop: 0 }}>{ROLE_BLURB[profile.adminRole]}</p>
            <div className="adm-inline" style={{ flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              {(data.roles[profile.adminRole] || []).map(permission => (
                <Badge key={permission} tone="neutral">
                  {permissionLabels[permission] || permission}
                </Badge>
              ))}
            </div>
            <div className="adm-note" style={{ marginTop: 14 }}>
              Roles are checked server-side. Hiding a menu item is a convenience; the API refuses the request even if the
              URL is typed directly.
            </div>
          </Card>
        </div>
      ) : null}

      {activeTab === "security" ? (
        <div className="adm-grid-2">
          <Card title="Change password" subtitle="At least 8 characters. Every other device is signed out.">
            <div className="adm-form-grid">
              <Field label="Current password" span>
                <input
                  className="adm-input"
                  type="password"
                  value={current}
                  onChange={event => setCurrent(event.target.value)}
                  autoComplete="current-password"
                />
              </Field>
              <Field label="New password">
                <input
                  className="adm-input"
                  type="password"
                  value={next}
                  onChange={event => setNext(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                />
              </Field>
              <Field label="Confirm new password">
                <input
                  className="adm-input"
                  type="password"
                  value={confirm}
                  onChange={event => setConfirm(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                />
              </Field>
            </div>
            <div className="adm-inline" style={{ marginTop: 14 }}>
              <span className="adm-mini">Passwords are stored as scrypt hashes, never as text.</span>
              <button
                type="button"
                className="adm-btn"
                style={{ marginLeft: "auto" }}
                onClick={() => void changePassword()}
                disabled={busy || !current || !next || !confirm}
              >
                {busy ? "Updating…" : "Update password"}
              </button>
            </div>
          </Card>

          <Card title="Active sessions" subtitle="One cookie per browser or device">
            <p className="adm-hint" style={{ marginTop: 0, lineHeight: 1.7 }}>
              Signing in from a new browser creates a separate session. If you signed in on a device you no longer use,
              sign those sessions out. Your current browser stays signed in.
            </p>
            <div className="adm-inline" style={{ marginTop: 10 }}>
              <Badge tone="good">This device is signed in</Badge>
              <span className="adm-mini">Session expires automatically after 12 hours.</span>
            </div>
            <div className="adm-inline" style={{ marginTop: 16 }}>
              <button type="button" className="adm-btn ghost" onClick={() => void signOutOthers()} disabled={busy}>
                <Icon name="logout" size={14} /> Sign out other devices
              </button>
            </div>
            <div className="adm-note" style={{ marginTop: 14 }}>
              A blocked account is signed out of every device the moment it is blocked.
            </div>
          </Card>
        </div>
      ) : null}

      {activeTab === "team" ? (
        <>
          <Card
            title="Admin team"
            subtitle={`${team.length} account${team.length === 1 ? "" : "s"} · roles take effect on the next request`}
            tools={
              <div className="adm-inline">
                <SearchBox value={teamQuery} onChange={setTeamQuery} placeholder="Name or email…" />
                <button type="button" className="adm-btn sm" onClick={() => setCreateOpen(true)}>
                  <Icon name="plus" size={13} /> Add admin
                </button>
              </div>
            }
          >
            {teamRows.length ? (
              <div className="adm-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Admin</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th className="adm-hide-sm">Joined</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {teamRows.map(member => {
                      const isSelf = member.id === profile.id;
                      return (
                        <tr key={member.id}>
                          <td>
                            <div className="adm-product-name">
                              {member.name}
                              {isSelf ? <span className="adm-sub"> (you)</span> : null}
                            </div>
                            <div className="adm-product-meta">{member.email}</div>
                          </td>
                          <td>
                            <select
                              className="adm-select"
                              value={member.adminRole}
                              onChange={event => void setRole(member, event.target.value as AdminRole)}
                              disabled={isSelf || rowBusy === member.id}
                              aria-label={`Role for ${member.email}`}
                            >
                              {ROLE_OPTIONS.map(role => (
                                <option key={role} value={role}>
                                  {ROLE_LABELS[role]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <Badge tone={member.blocked ? "bad" : "good"}>{member.blocked ? "Blocked" : "Active"}</Badge>
                          </td>
                          <td className="adm-hide-sm">{dateShort(member.createdAt)}</td>
                          <td>
                            <div className="adm-row-actions">
                              <button
                                type="button"
                                className="adm-btn sm ghost"
                                onClick={() => {
                                  setResetTarget(member);
                                  setResetPassword("");
                                }}
                                disabled={rowBusy === member.id}
                              >
                                Reset password
                              </button>
                              <button
                                type="button"
                                className={`adm-btn sm ${member.blocked ? "" : "danger"}`}
                                onClick={() => void toggleBlock(member)}
                                disabled={isSelf || rowBusy === member.id}
                              >
                                {member.blocked ? "Unblock" : "Block"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                icon="users"
                title={team.length ? "No admin matches" : "Only you so far"}
                text={team.length ? "Clear the search." : "Add a manager or support account so the store is not tied to one person."}
                action={
                  <button type="button" className="adm-btn" onClick={() => setCreateOpen(true)}>
                    <Icon name="plus" size={14} /> Add admin
                  </button>
                }
              />
            )}
          </Card>

          <div className="adm-grid-2" style={{ marginTop: 16 }}>
            {ROLE_OPTIONS.map(role => (
              <Card key={role} title={ROLE_LABELS[role]} subtitle={ROLE_BLURB[role]}>
                <div className="adm-inline" style={{ flexWrap: "wrap", gap: 6 }}>
                  {(data.roles[role] || []).map(permission => (
                    <Badge key={permission} tone={permission === "finance" || permission === "settings" ? "rose" : "neutral"}>
                      {permissionLabels[permission] || permission}
                    </Badge>
                  ))}
                </div>
              </Card>
            ))}
          </div>

          <Card title="Protection rules" subtitle="Enforced by the API">
            <ul className="adm-hint" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
              <li>The last active Owner cannot be blocked or demoted, so nobody can lock the store out.</li>
              <li>A blocked account cannot sign in, and its open sessions are revoked immediately.</li>
              <li>You cannot change your own role or block yourself; another owner must do it.</li>
              <li>Resetting a password signs that admin out of every device.</li>
            </ul>
          </Card>
        </>
      ) : null}

      {activeTab === "activity" ? (
        <>
          <Card title="Login history" subtitle="Successful and failed sign-in attempts" 
            tools={
              <div className="adm-tabs">
                {(["admin", "failed", "all"] as const).map(value => (
                  <button
                    key={value}
                    type="button"
                    className={`adm-tab ${loginFilter === value ? "is-active" : ""}`}
                    onClick={() => setLoginFilter(value)}
                  >
                    {value === "admin" ? "Admins" : value === "failed" ? "Failed" : "All"}
                  </button>
                ))}
              </div>
            }
          >
            {loginRows.length ? (
              <div className="adm-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Account</th>
                      <th>Result</th>
                      <th className="adm-hide-sm">IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loginRows.slice(0, 80).map(entry => (
                      <tr key={entry.id}>
                        <td className="tight">{dateTime(entry.at)}</td>
                        <td>
                          <div>{entry.email}</div>
                          <div className="adm-sub">{entry.role === "ADMIN" ? "Admin" : "Customer"}</div>
                        </td>
                        <td>
                          <Badge tone={entry.ok ? "good" : "bad"}>{entry.ok ? "Signed in" : "Failed"}</Badge>
                        </td>
                        <td className="adm-hide-sm">{entry.ip || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon="shield" title="No login attempts recorded" text="Sign-in attempts appear here with the account and result." />
            )}
          </Card>

          <Card title="Activity log" subtitle="Changes made from the admin panel, newest first" >
            {activity.length ? (
              <div className="adm-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Actor</th>
                      <th>Action</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activity.map(entry => (
                      <tr key={entry.id}>
                        <td className="tight" title={dateTime(entry.at)}>
                          {timeAgo(entry.at)}
                        </td>
                        <td>{entry.actor}</td>
                        <td>{entry.action}</td>
                        <td className="adm-sub" style={{ whiteSpace: "normal" }}>
                          {entry.target || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon="clock" title="Nothing recorded yet" text="Saving products, orders, settings and coupons writes an entry here." />
            )}
          </Card>
        </>
      ) : null}

      <Modal
        open={createOpen}
        title="Add an admin"
        subtitle="They can sign in immediately with this password"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <button type="button" className="adm-btn ghost" onClick={() => setCreateOpen(false)} disabled={rowBusy !== ""}>
              Cancel
            </button>
            <button
              type="button"
              className="adm-btn"
              onClick={() => void createAdmin()}
              disabled={rowBusy !== "" || !createForm.name.trim() || !createForm.email.trim() || createForm.password.length < 8}
            >
              {rowBusy === "create" ? "Creating…" : "Create account"}
            </button>
          </>
        }
      >
        <div className="adm-form-grid">
          <Field label="Full name">
            <input className="adm-input" value={createForm.name} onChange={event => setCreateForm({ ...createForm, name: event.target.value })} maxLength={80} />
          </Field>
          <Field label="Email">
            <input className="adm-input" type="email" value={createForm.email} onChange={event => setCreateForm({ ...createForm, email: event.target.value })} maxLength={200} autoComplete="off" />
          </Field>
          <Field label="Temporary password" hint="At least 8 characters. Share it securely.">
            <input className="adm-input" type="password" value={createForm.password} onChange={event => setCreateForm({ ...createForm, password: event.target.value })} autoComplete="new-password" />
          </Field>
          <Field label="Role" hint={ROLE_BLURB[createForm.adminRole]}>
            <select className="adm-select" value={createForm.adminRole} onChange={event => setCreateForm({ ...createForm, adminRole: event.target.value as AdminRole })}>
              {ROLE_OPTIONS.map(role => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="adm-note" style={{ marginTop: 12 }}>
          Creating a second Owner is recommended: it prevents a single lost password from locking the panel.
        </div>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        title="Reset password"
        subtitle={resetTarget?.email}
        onClose={() => setResetTarget(null)}
        footer={
          <>
            <button type="button" className="adm-btn ghost" onClick={() => setResetTarget(null)} disabled={rowBusy !== ""}>
              Cancel
            </button>
            <button type="button" className="adm-btn" onClick={() => void resetAdminPassword()} disabled={rowBusy !== "" || resetPassword.length < 8}>
              {rowBusy === "reset" ? "Resetting…" : "Reset password"}
            </button>
          </>
        }
      >
        <Field label="New temporary password" hint="The account is signed out of every device afterwards.">
          <input
            className="adm-input"
            type="password"
            value={resetPassword}
            onChange={event => setResetPassword(event.target.value)}
            autoComplete="new-password"
            minLength={8}
          />
        </Field>
      </Modal>
    </>
  );
}
