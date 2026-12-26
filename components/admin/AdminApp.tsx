"use client";

import { useCallback, useSyncExternalStore, useState } from "react";
import Overview from "@/components/admin/Overview";
import Products from "@/components/admin/Products";
import Categories from "@/components/admin/Categories";
import Sellers from "@/components/admin/Sellers";
import Orders from "@/components/admin/Orders";
import Customers from "@/components/admin/Customers";
import Content from "@/components/admin/Content";
import Offers from "@/components/admin/Offers";
import Finance from "@/components/admin/Finance";
import Support from "@/components/admin/Support";
import ImageSearch from "@/components/admin/ImageSearch";
import Settings from "@/components/admin/Settings";
import { Icon, Notice, initials } from "@/components/admin/ui";
import { ROLE_LABELS, hasPermission, roleOf, type AdminRole, type Permission } from "@/lib/admin/types";

export type AdminUser = {
  name: string;
  email: string;
  adminRole?: AdminRole;
  blocked?: boolean;
};

type Section = {
  id: string;
  label: string;
  title: string;
  description: string;
  icon: string;
  permission: Permission;
};

const NAV: { group: string; items: Section[] }[] = [
  {
    group: "Commerce",
    items: [
      { id: "overview", label: "Dashboard", title: "Dashboard", description: "Revenue, orders and catalogue health at a glance.", icon: "dashboard", permission: "dashboard" },
      { id: "products", label: "Products", title: "Products", description: "Create, price, stock and publish every piece in the catalogue.", icon: "bag", permission: "products" },
      { id: "categories", label: "Categories", title: "Categories", description: "Organise the catalogue with categories, subcategories, images and order.", icon: "grid", permission: "categories" },
      { id: "sellers", label: "Sellers", title: "Sellers", description: "Review applications, approve catalogues and track seller performance.", icon: "store", permission: "sellers" },
      { id: "orders", label: "Orders", title: "Orders", description: "Fulfil orders, add tracking, handle returns and issue refunds.", icon: "receipt", permission: "orders" },
      { id: "customers", label: "Customers", title: "Customers", description: "Profiles, order history, lifetime spend and account access.", icon: "users", permission: "customers" },
    ],
  },
  {
    group: "Storefront",
    items: [
      { id: "content", label: "Content", title: "Homepage & Content", description: "Hero banners, side banners, brand logo, Instagram gallery, sale banner, collections, founder story and footer copy.", icon: "layout", permission: "content" },
      { id: "payments", label: "Payments & Finance", title: "Payments & Finance", description: "Transactions, refunds, gateway status and commission settings.", icon: "card", permission: "finance" },
      { id: "offers", label: "Offers & Marketing", title: "Offers & Marketing", description: "Coupons, expiry, usage limits and storefront campaigns.", icon: "tag", permission: "marketing" },
    ],
  },
  {
    group: "Operations",
    items: [
      { id: "support", label: "Customer Support", title: "Customer Support", description: "Read, reply to and close customer messages.", icon: "chat", permission: "support" },
      { id: "search", label: "AI Image Search", title: "AI Image Search", description: "Index health, real search history, failures and matching settings.", icon: "camera", permission: "search" },
    ],
  },
  {
    group: "System",
    items: [
      { id: "settings", label: "Settings & Security", title: "Settings & Security", description: "Your profile, password, admin team, roles and audit history.", icon: "settings", permission: "settings" },
      { id: "account", label: "My account", title: "My account", description: "Your profile, password and signed-in devices.", icon: "shield", permission: "dashboard" },
    ],
  },
];

const ALL: Section[] = NAV.flatMap(group => group.items);

// The active module lives in the URL so links and the back button work. Reading it
// through an external store avoids writing state from an effect on mount, which
// also means the server render and the first client render agree.
const sectionListeners = new Set<() => void>();

function readSection(): string {
  const requested = new URLSearchParams(window.location.search).get("m") || "overview";
  return ALL.some(entry => entry.id === requested) ? requested : "overview";
}

function subscribeSection(onChange: () => void) {
  sectionListeners.add(onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    sectionListeners.delete(onChange);
    window.removeEventListener("popstate", onChange);
  };
}

const serverSection = () => "overview";

export default function AdminApp({ user }: { user: AdminUser }) {
  const role = roleOf(user.adminRole);
  const section = useSyncExternalStore(subscribeSection, readSection, serverSection);
  const [menu, setMenu] = useState(false);

  const open = useCallback((id: string) => {
    const url = new URL(window.location.href);
    if (id === "overview") url.searchParams.delete("m");
    else url.searchParams.set("m", id);
    window.history.pushState({}, "", url);
    sectionListeners.forEach(listener => listener());
    setMenu(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [setMenu]);

  const current = ALL.find(entry => entry.id === section) || ALL[0];
  const permitted = hasPermission(role, current.permission);

  async function signOut() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login?portal=admin";
    }
  }

  return (
    <div className="adm">
      {menu ? <div className="adm-scrim" onClick={() => setMenu(false)} /> : null}

      <aside className={`adm-side ${menu ? "is-open" : ""}`}>
        <div className="adm-brand">
          <div className="adm-brand-mark">R</div>
          <div>
            <div className="adm-brand-name">ROUO</div>
            <div className="adm-brand-sub">Admin Studio</div>
          </div>
        </div>

        <nav className="adm-nav" aria-label="Admin sections">
          {NAV.map(group => {
            const items = group.items.filter(entry => hasPermission(role, entry.permission));
            if (!items.length) return null;
            return (
              <div key={group.group}>
                <div className="adm-nav-group">{group.group}</div>
                {items.map(entry => (
                  <button
                    key={entry.id}
                    type="button"
                    className={`adm-nav-item ${entry.id === section ? "is-active" : ""}`}
                    onClick={() => open(entry.id)}
                    aria-current={entry.id === section ? "page" : undefined}
                  >
                    <Icon name={entry.icon} size={16} />
                    {entry.label}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="adm-side-foot">
          <div className="adm-side-user">
            <span className="adm-avatar">{initials(user.name)}</span>
            <div style={{ minWidth: 0 }}>
              <div className="adm-side-user-name">{user.name}</div>
              <div className="adm-side-user-role">{ROLE_LABELS[role]}</div>
            </div>
          </div>
          <button type="button" className="adm-signout" onClick={() => void signOut()}>
            <Icon name="logout" size={14} /> Sign out
          </button>
        </div>
      </aside>

      <div className="adm-main">
        <header className="adm-top">
          <button type="button" className="adm-menu-btn" onClick={() => setMenu(true)} aria-label="Open navigation">
            <Icon name="menu" size={19} />
          </button>
          <div className="adm-crumbs">
            <div className="adm-eyebrow">
              ROUO Admin · {NAV.find(group => group.items.some(item => item.id === section))?.group || "Commerce"}
            </div>
            <h1 className="adm-title">{current.title}</h1>
          </div>
          <div className="adm-top-actions">
            <a className="adm-top-link" href="/" target="_blank" rel="noreferrer">
              <Icon name="external" size={13} /> <span>View store</span>
            </a>
            <span className="adm-avatar" style={{ width: 34, height: 34, fontSize: 13 }}>
              {initials(user.name)}
            </span>
          </div>
        </header>

        <main className="adm-body">
          {!permitted ? (
            <Notice kind="error">
              Your {ROLE_LABELS[role].toLowerCase()} role does not include access to {current.title}. Ask an owner to
              change your role in Settings &amp; Security.
            </Notice>
          ) : (
            <>
              {role !== "OWNER" ? (
                <div className="adm-role-note">
                  <Icon name="shield" size={14} />
                  Signed in as {ROLE_LABELS[role]}. Sections outside your role are hidden and their APIs reject
                  requests.
                </div>
              ) : null}
              {renderSection(section, open)}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function renderSection(section: string, open: (id: string) => void) {
  switch (section) {
    case "overview":
      return <Overview onNavigate={open} />;
    case "products":
      return <Products />;
    case "categories":
      return <Categories />;
    case "sellers":
      return <Sellers />;
    case "orders":
      return <Orders />;
    case "customers":
      return <Customers />;
    case "content":
      return <Content />;
    case "payments":
      return <Finance onNavigate={open} />;
    case "offers":
      return <Offers />;
    case "support":
      return <Support />;
    case "search":
      return <ImageSearch />;
    case "settings":
      return <Settings />;
    case "account":
      return <Settings accountOnly />;
    default:
      return <Overview onNavigate={open} />;
  }
}
