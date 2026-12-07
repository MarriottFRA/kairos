// Import specific React and ReactDOM functions
import React, { useState, useEffect, useCallback, useRef  } from "react";
// Import specific components from react-router-dom
import { Routes, Route, Outlet, Link, useNavigate, useMatches } from "react-router-dom";
import {
  Building2,
  ChartColumn,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  CloudSync,
  Download,
  Ellipsis,
  ExternalLink,
  FileText,
  House,
  IdCard,
  LogOut,
  Menu as MenuIcon,
  NotebookPen,
  RefreshCw,
  Settings,
  Split,
  Upload,
  User,
  Waypoints,
} from "lucide-react";
import {
  Avatar,
  Chip,
  Divider,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  cn,
  iconSize,
  type MenuItemProps,
  type MenuProps,
} from "@/components/ui";
import AccountPortalDialog from "../components/account/AccountPortalDialog";
import TermsAcceptanceGate from "../components/legal/TermsAcceptanceGate";
import { onAccessDenied } from "../services/api";
import ThemeToggle from "./customComponents/themeToggle";
import WhatsNewBell from "../components/common/WhatsNewBell";
import { useSettingsStore } from "../store/settings";
import PlanningContextPicker from "../components/positions/PlanningContextPicker";
import authService, { Hotel } from "../services/auth";
import { syncMappingTables } from "../services/mappingTablesService";
import { contextChipClassName } from "../components/ContextChip";

// window.ipcApi / window.authApi are typed globally (src/renderer.ts,
// src/services/auth.ts) — no local augmentation needed here.

// Custom styled components for modern menu
//
// Both app-bar menus hang from a fixed point under the bar's right edge rather
// than from their trigger: 16px in from the window edge, 16px below the 48px
// bar. `anchorPosition` is that point; the popup's top-right corner meets it.
const APP_BAR_MENU_TOP = 64;
const APP_BAR_MENU_RIGHT = 16;

function StyledMenu({ paperClassName, ...props }: MenuProps) {
  return (
    <Menu
      anchorReference="anchorPosition"
      anchorPosition={{
        top: APP_BAR_MENU_TOP,
        left: document.documentElement.clientWidth - APP_BAR_MENU_RIGHT,
      }}
      anchorOrigin={{
        vertical: 'bottom',
        horizontal: 'right',
      }}
      transformOrigin={{
        vertical: 'top',
        horizontal: 'right',
      }}
      paperClassName={cn(
        "relative min-w-[280px] max-w-[320px] rounded-xl p-2 shadow-[0px_5px_25px_rgba(0,0,0,0.15)] [filter:drop-shadow(0px_2px_8px_rgba(0,0,0,0.15))]",
        paperClassName
      )}
      {...props}
    />
  );
}

function StyledMenuItem({ className, ...props }: MenuItemProps) {
  return (
    <MenuItem
      className={cn("my-0.5 rounded-lg px-3 py-2.5 data-[highlighted]:bg-primary/8", className)}
      {...props}
    />
  );
}

function UserInfoSection({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 border-b border-line p-4">{children}</div>
  );
}

// The drawer, as data. Sections are ordered the way a hotel actually works
// through the tool — set the shape of the estate up, key the numbers in, move
// them to and from the BST, then read them back out.
//
// `path` omitted means the row is not navigable: `comingSoon` rows are the
// reports we have designed but not built, and `hint` is the plain caption at
// the end of a section. Both are deliberately un-clickable rather than routed
// to an empty page — a dead-end screen reads as a bug, a greyed row reads as a
// roadmap.
//
// `badge` is the other half of that: a row that DOES work but carries a
// caveat. It wears the same chip as "Soon" and stays fully live.
type NavItem = {
  key: string;
  label: string;
  icon: React.ReactNode;
  path?: string;
  comingSoon?: boolean;
  hint?: boolean;
  badge?: string;
};

type NavSection = {
  key: string;
  // Untitled sections render bare — only Home, which needs no explaining.
  title?: string;
  items: NavItem[];
};

const NAV_SECTIONS: NavSection[] = [
  {
    key: "top",
    items: [{ key: "home", label: "Home", icon: <House />, path: "home" }],
  },
  {
    // Both are estate-shape questions answered once per year and then left
    // alone, and both are legitimately skippable — a single hotel never opens
    // Clusters. They sit above the daily work so they are found on day one and
    // ignored thereafter.
    key: "setup",
    title: "Setup",
    items: [
      { key: "clusters", label: "Clusters", icon: <Waypoints />, path: "clusters" },
      { key: "kpi-drivers", label: "KPI Drivers", icon: <ChartNoAxesCombined />, path: "kpi-drivers" },
    ],
  },
  {
    // Positions leads: it is where the overwhelming majority of the time in
    // this tool is spent. It is not styled any heavier than its neighbours —
    // bolding one row would read as "selected" and fight the real active state.
    key: "data-input",
    title: "Data Input",
    items: [
      { key: "positions", label: "Positions", icon: <IdCard />, path: "positions" },
      { key: "manual-input", label: "Manual Input", icon: <NotebookPen />, path: "manual-input" },
      { key: "allocations", label: "Allocations", icon: <Split />, path: "allocations" },
    ],
  },
  {
    // Grouped by the system on the other end rather than by pipeline order:
    // everything here is a conversation with the BST workbook. Results sits
    // between the two halves because it is exactly what a push sends.
    key: "bst",
    title: "BST",
    items: [
      { key: "budget-pull", label: "BST Pull", icon: <Download />, path: "budget-pull" },
      { key: "results", label: "Results", icon: <ChartColumn />, path: "results" },
      { key: "bst-push", label: "BST Push", icon: <Upload />, path: "bst-push" },
    ],
  },
  {
    key: "reports",
    title: "Reports",
    // One entry: the page's own rail lists the P&L reports, the budget pack
    // and the payroll bridge, and they share the scenario picker.
    // Badged while the team tests it — the page itself carries the detail and
    // the date. Drop the badge here and <BetaNotice /> there together.
    items: [{ key: "reports", label: "Reports", icon: <FileText />, path: "reports", badge: "Beta" }],
  },
  {
    // Deliberately last and on its own: everything above works offline and
    // always has. Sync is the one tab that talks to a server, and a hotel that
    // never opens it loses nothing. Delegation has no entry of its own — it is
    // always ABOUT a plan, so it is reached from a plan's card here.
    key: "online",
    title: "Online",
    items: [{ key: "sync", label: "Sync", icon: <CloudSync />, path: "sync" }],
  },
];

function DrawerHeader({ children }: { children?: React.ReactNode }) {
  return (
    // necessary for content to be below app bar
    <div className="flex h-12 min-h-12 items-center justify-end px-2">{children}</div>
  );
}

export default function SignedInLanding() {
  const [open, setOpen] = React.useState(true);
  const [user, setUser] = useState<any>(null);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [currentHotelName, setCurrentHotelName] = useState<string>('');
  const selectedHotelOu = useSettingsStore((s) => s.selectedHotelOu);
  const setSelectedHotelOu = useSettingsStore((s) => s.setSelectedHotelOu);
  const navigate = useNavigate();

  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const accountMenuOpen = Boolean(anchorEl);

  const [hotelAnchorEl, setHotelAnchorEl] = useState<null | HTMLElement>(null);
  const hotelMenuOpen = Boolean(hotelAnchorEl);

  // Shared by the account menu entry and the "you don't have access" handler.
  const [portalDialogOpen, setPortalDialogOpen] = useState(false);
  const [portalDialogCopy, setPortalDialogCopy] = useState<{
    title?: string;
    message?: string;
    actionLabel?: string;
  }>({});

  // Determine page title from route handle metadata
  const matches = useMatches();
  const pageTitle = React.useMemo(() => {
    const withTitles = [...matches].reverse().find((m: any) => m.handle && (m.handle as any).title);
    return (withTitles?.handle as any)?.title ?? "Kairos";
  }, [matches]);


  const handleDrawerOpen = () => {
    setOpen(true);
  };

  const handleDrawerClose = () => {
    setOpen(false);
  };


  const listItemButtonClass = cn("min-h-12 px-5", !open && "justify-center");
  const listItemIconClass = cn("min-w-0 justify-center", open ? "mr-6" : "mr-auto");
  const listItemTextClass = open ? "opacity-100" : "opacity-0";

  // Section headings are labels, not rows: quiet, tight to the group they
  // introduce, and indented to the same gutter as the item text below them.
  const navSectionHeaderClass =
    "block px-5 pb-1 pt-4 text-[0.6875rem] font-bold uppercase leading-[1.6] tracking-[0.08em] text-muted";

  // Sized down from the default chip so it reads as an annotation on the row
  // rather than a second control competing with it. Shared by "Soon" and by
  // the badges on live rows, so the two never compete for attention.
  const comingSoonChipClass =
    "ml-2 h-[18px] shrink-0 text-[0.625rem] font-semibold tracking-[0.04em] text-muted [&>span]:px-1.5";

  const navHintClass = "min-h-9 gap-2 px-5 text-disabled";

  // The rail: 240px open, icon-only (57px, 65px from 600px up) collapsed.
  const drawerWidthClass = open ? "w-60" : "w-[57px] min-[600px]:w-[65px]";


const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
  setAnchorEl(event.currentTarget);
};

const handleMenuClose = () => {
  setAnchorEl(null);
};

// Hotel menu handlers
const handleHotelMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
  setHotelAnchorEl(event.currentTarget);
};

const handleHotelMenuClose = () => {
  setHotelAnchorEl(null);
};

const handleHotelSelect = async (hotel: Hotel) => {
  await setSelectedHotelOu(hotel.ou);
  // Settings are now saved automatically within setSelectedHotelOu
  setCurrentHotelName(hotel.hotel_name);
  handleHotelMenuClose();
};

// Menu item handlers
const handleProfile = () => {
  navigate("/signed-in-landing/profile");
  handleMenuClose();
};

// Account, access requests and permissions all live on the Atlas portal —
// the desktop app has no API surface for them. The dialog explains that
// before handing the user to their default browser.
const handleAccountPortal = () => {
  setPortalDialogCopy({});
  setPortalDialogOpen(true);
  handleMenuClose();
};

const handleSettings = () => {
  navigate("/signed-in-landing/settings");
  handleMenuClose();
};

const handleHelp = () => {
  navigate("/signed-in-landing/help");
  handleMenuClose();
};

// Sign out function
const handleSignOut = useCallback(async () => {
  try {
    // Revokes the session server-side and wipes local tokens in main.
    await authService.logout();
    navigate("/", { replace: true });
  } catch (error) {
    console.error("Sign out failed:", error);
  }
  handleMenuClose();
}, [navigate]);

  // Get current user data
  useEffect(() => {
    const fetchCurrentUser = async () => {
      try {
        // Get user info from API (same as profile page)
        const userInfo = await authService.getCurrentUser();
        setUser(userInfo);
      } catch (error) {
        console.error("Failed to get user data:", error);
      }
    };

    fetchCurrentUser();
  }, []);

  // Surface a denied business call as an explanation rather than a silent
  // no-op. Permissions are granted on Atlas, so the dialog is the same one the
  // account menu opens — only the copy differs.
  useEffect(
    () =>
      onAccessDenied(() => {
        setPortalDialogCopy({
          title: "You don't have access to this",
          message:
            "Your account isn't granted access to this part of Kairos yet. " +
            "Request it on the Atlas portal — it opens in your default web browser.",
          actionLabel: "Request access",
        });
        setPortalDialogOpen(true);
      }),
    []
  );

  // Version-gated sync of the cached mapping reference tables, once per signed-in
  // session. These change extremely infrequently, so this is a cheap /version
  // probe that only pulls the bulk payloads when the server version has moved.
  // Fire-and-forget: a failure here never blocks the shell (the settings screen
  // has a manual rebuild button as a fallback).
  useEffect(() => {
    syncMappingTables().catch((error) => {
      console.warn("Mapping tables sync skipped:", error);
    });
  }, []);

  // Load hotels (live read) and resolve the current hotel name
  useEffect(() => {
    const loadHotels = async () => {
      try {
        const hotelList = await authService.getHotels();
        setHotels(hotelList);

        if (selectedHotelOu) {
          const currentHotel = hotelList.find(h => h.ou === selectedHotelOu);
          if (currentHotel) {
            setCurrentHotelName(currentHotel.hotel_name);
          } else if (hotelList.length > 0) {
            // Saved hotel not found — fall back to the first available one
            const firstHotel = hotelList[0];
            await setSelectedHotelOu(firstHotel.ou);
            setCurrentHotelName(firstHotel.hotel_name);
          }
        } else if (hotelList.length > 0) {
          // No hotel selected yet — auto-select the first one
          const firstHotel = hotelList[0];
          await setSelectedHotelOu(firstHotel.ou);
          setCurrentHotelName(firstHotel.hotel_name);
        }
      } catch (error) {
        console.error("Failed to load hotels:", error);
      }
    };

    loadHotels();
  }, [selectedHotelOu]);

  const userEmail = user?.email || '';
  // Extract username from email (part before @) for friendly display
  const friendlyName = userEmail ? userEmail.split('@')[0] : 'User';
  // Use first 2 letters of email username for initials
  const userInitials = friendlyName ? friendlyName.substring(0, 2).toUpperCase() : 'U';


  return (
    <div className="flex">
      <header
        className={cn(
          "fixed right-0 top-0 z-[1201] box-border flex w-full shrink-0 flex-col bg-paper text-fg shadow-[0_1px_3px_rgba(0,0,0,0.12)]",
          open && "ml-60 w-[calc(100%-240px)]"
        )}
      >
        <div className="relative flex min-h-12 items-center px-4 min-[600px]:px-6">
          <IconButton
            aria-label="open drawer"
            onClick={handleDrawerOpen}
            edge="start"
            color="inherit"
            className={cn("mr-10", open && "hidden")}
          >
            <MenuIcon size={iconSize.medium} />
          </IconButton>
          <div className="grow truncate text-h6 font-semibold">
            {pageTitle}
          </div>

          {/* Modern User menu section */}
          <div className="flex items-center gap-2">
            {/* Scope selectors, outermost first: hotel > year > scenario. All
                three are the same outlined chip + dropdown menu, so the row
                reads as one control family rather than three widgets. */}
            {/* Hotel selector button */}
            {currentHotelName && (
              <Tooltip title="Switch hotel">
                <Chip
                  icon={<Building2 />}
                  label={currentHotelName}
                  size="small"
                  variant="outlined"
                  clickable
                  onClick={handleHotelMenuOpen}
                  // deleteIcon is the only slot that puts an affordance on the
                  // trailing edge of a Chip; it opens the menu rather than
                  // deleting anything.
                  deleteIcon={<ChevronDown />}
                  onDelete={handleHotelMenuOpen}
                  className={contextChipClassName}
                />
              </Tooltip>
            )}

            {/* Budget year + scenario. Persisted settings, so the selection
                holds as you step across screens — the Positions grid and the
                report packs all read the same pair. */}
            <PlanningContextPicker />

            {/* What's new (global) */}
            <WhatsNewBell />

            {/* Theme toggle (global) */}
            <ThemeToggle />

            {/* User Avatar and Menu */}
            <IconButton
              onClick={handleMenuOpen}
              size="small"
              className="p-1 hover:bg-primary/8"
              aria-controls={accountMenuOpen ? 'account-menu' : undefined}
              aria-haspopup="true"
              aria-expanded={accountMenuOpen ? 'true' : undefined}
            >
              <Avatar className="size-9 cursor-pointer bg-primary text-[0.875rem] font-semibold text-bg transition-all duration-200 hover:scale-105 hover:shadow-[0_4px_12px_rgba(0,0,0,0.15)] dark:bg-primary">
                {userInitials}
              </Avatar>
            </IconButton>

            <StyledMenu
              id="account-menu"
              open={accountMenuOpen}
              onClose={handleMenuClose}
              // The little pointer on the top edge, lined up with the avatar.
              paperClassName="overflow-visible before:absolute before:right-7 before:top-0 before:z-0 before:block before:size-2.5 before:-translate-y-1/2 before:rotate-45 before:bg-paper before:content-['']"
            >
              {/* User Info Section */}
              <UserInfoSection>
                <Avatar className="size-12 bg-primary font-semibold text-bg dark:bg-primary">
                  {userInitials}
                </Avatar>
                <div className="min-w-0 flex-1">
                  <h6 className="text-subtitle1 font-semibold leading-[1.2]">
                    {friendlyName}
                  </h6>
                  <p className="truncate text-body2 text-muted">
                    {userEmail || 'Active User'}
                  </p>
                </div>
              </UserInfoSection>

              {/* Menu Items */}
              <div className="p-2">
                <StyledMenuItem onClick={handleProfile}>
                  <ListItemIcon>
                    <User size={iconSize.small} />
                  </ListItemIcon>
                  <ListItemText>My Profile</ListItemText>
                </StyledMenuItem>

                <StyledMenuItem onClick={handleAccountPortal}>
                  <ListItemIcon>
                    <ExternalLink size={iconSize.small} />
                  </ListItemIcon>
                  <ListItemText>Account & access</ListItemText>
                </StyledMenuItem>

                <StyledMenuItem onClick={handleSettings}>
                  <ListItemIcon>
                    <Settings size={iconSize.small} />
                  </ListItemIcon>
                  <ListItemText>Settings</ListItemText>
                </StyledMenuItem>

                <StyledMenuItem onClick={handleHelp}>
                  <ListItemIcon>
                    <CircleHelp size={iconSize.small} />
                  </ListItemIcon>
                  <ListItemText>Help & Support</ListItemText>
                </StyledMenuItem>

                <Divider className="my-2" />

                <StyledMenuItem
                  onClick={handleSignOut}
                  className="text-error data-[highlighted]:bg-error/8"
                >
                  <ListItemIcon className="text-error dark:text-error">
                    <LogOut size={iconSize.small} />
                  </ListItemIcon>
                  <ListItemText>Sign Out</ListItemText>
                </StyledMenuItem>
              </div>
            </StyledMenu>

            {/* Hotel Selection Menu (same spot under the bar as the user menu) */}
            <StyledMenu
              id="hotel-menu"
              open={hotelMenuOpen}
              onClose={handleHotelMenuClose}
              paperClassName="max-h-[400px] overflow-auto"
            >
              {/* Hotel Menu Header */}
              <div className="flex items-center justify-between p-4 pb-2">
                <h6 className="text-subtitle2 font-semibold text-muted">
                  Select Hotel
                </h6>
                <Tooltip title="Refresh hotels">
                  <IconButton
                    size="small"
                    onClick={async (e) => {
                      e.stopPropagation();
                      try {
                        // Refresh cache and reload hotels
                        const refreshedHotels = await authService.refreshHotelsCache();
                        setHotels(refreshedHotels);
                      } catch (error) {
                        console.error('Failed to refresh hotels:', error);
                      }
                    }}
                    className="text-muted hover:bg-primary/8 dark:text-muted"
                  >
                    <RefreshCw size={iconSize.small} />
                  </IconButton>
                </Tooltip>
              </div>
              <Divider />

              {/* Hotel List */}
              <div className="p-2">
                {hotels.map((hotel) => (
                  <StyledMenuItem
                    key={hotel.ou}
                    onClick={() => handleHotelSelect(hotel)}
                    selected={hotel.ou === selectedHotelOu}
                  >
                    <ListItemIcon>
                      <Building2 size={iconSize.small} />
                    </ListItemIcon>
                    <ListItemText
                      primary={hotel.hotel_name}
                      secondary={hotel.ou}
                      secondaryClassName="text-[0.75rem] leading-[1.43] text-muted"
                    />
                    {hotel.ou === selectedHotelOu && (
                      <Check size={iconSize.small} className="ml-2 shrink-0 text-primary" />
                    )}
                  </StyledMenuItem>
                ))}
              </div>
            </StyledMenu>
          </div>
        </div>
      </header>
      {/* The nav rail. The <aside> holds the rail's width in the flex row; the
          panel inside it is pinned to the window so it stays put while a page
          scrolls. */}
      <aside className={cn("box-border shrink-0 overflow-x-hidden whitespace-nowrap", drawerWidthClass)}>
        <div
          className={cn(
            "fixed left-0 top-0 z-[1200] box-border flex h-full flex-col overflow-y-auto overflow-x-hidden border-r border-line bg-paper text-fg",
            drawerWidthClass
          )}
        >
          <DrawerHeader>
            <IconButton size="small" onClick={handleDrawerClose}>
              <ChevronLeft size={iconSize.medium} />
            </IconButton>
          </DrawerHeader>
          <Divider />
          <List>
            {NAV_SECTIONS.map((section, sectionIndex) => (
              <React.Fragment key={section.key}>
                {/* The section break has to survive the rail. Expanded, the
                    heading carries it; collapsed there is no room for a label, so
                    a rule stands in — otherwise the icons run together into one
                    undifferentiated column. */}
                {sectionIndex > 0 &&
                  (open ? (
                    <span className={navSectionHeaderClass}>
                      {section.title}
                    </span>
                  ) : (
                    <Divider className="my-2" />
                  ))}
                {section.items.map((item) =>
                  item.hint ? (
                    // Not a control — a sign-off for the section. Pointless in
                    // the rail, where there is no text to read.
                    open && (
                      <ListItem key={item.key} className={navHintClass}>
                        <Ellipsis size={iconSize.small} className="opacity-60" />
                        <span className="text-caption italic">
                          {item.label}
                        </span>
                      </ListItem>
                    )
                  ) : (
                    <ListItem key={item.key} disablePadding className="block">
                      {item.comingSoon ? (
                        // A disabled button swallows its own hover events, so the
                        // tooltip has to hang off a wrapper that is still live.
                        <Tooltip title="Coming soon" placement="right">
                          <span className="block">
                            <ListItemButton disabled className={listItemButtonClass}>
                              <ListItemIcon className={listItemIconClass}>{item.icon}</ListItemIcon>
                              {/* These labels are the longest in the drawer and
                                  share their row with the chip. Dropped a step in
                                  size so "Staffing Overview" still fits on one
                                  line at 240px; truncate is the belt-and-braces so a
                                  longer future report clips instead of reflowing
                                  the row to two lines. */}
                              <ListItemText
                                primary={item.label}
                                className={listItemTextClass}
                                primaryClassName="truncate text-[0.8125rem] leading-normal"
                              />
                              {open && (
                                <Chip label="Soon" size="small" variant="outlined" className={comingSoonChipClass} />
                              )}
                            </ListItemButton>
                          </span>
                        </Tooltip>
                      ) : (
                        <ListItemButton
                          className={listItemButtonClass}
                          onClick={() => navigate(`/signed-in-landing/${item.path}`)}
                        >
                          <ListItemIcon className={listItemIconClass}>{item.icon}</ListItemIcon>
                          <ListItemText primary={item.label} className={listItemTextClass} />
                          {open && item.badge && (
                            <Chip label={item.badge} size="small" variant="outlined" className={comingSoonChipClass} />
                          )}
                        </ListItemButton>
                      )}
                    </ListItem>
                  )
                )}
              </React.Fragment>
            ))}
          </List>
        </div>
      </aside>
      {/* min-w-0 is load-bearing. A flex item's automatic minimum is its
          content's min-content width, so without it this column can only grow —
          any page whose content refuses to shrink pushes `main` wider than the
          window, and everything laid out to the right of the fold becomes
          unreachable (no scrollbar; the shell is a fixed-height flex row). That
          is exactly how the Results inspector came to open off-screen. */}
      <main className="min-w-0 grow p-4">
        <DrawerHeader />
        <Outlet />
      </main>
      {/* One shell-level instance, shared by the account menu and the
          access-denied handler — never a stack of dialogs. */}
      <AccountPortalDialog
        open={portalDialogOpen}
        onClose={() => setPortalDialogOpen(false)}
        title={portalDialogCopy.title}
        message={portalDialogCopy.message}
        actionLabel={portalDialogCopy.actionLabel}
      />
      {/* Shown once per user per terms version, over whichever page they land
          on. It decides for itself whether to open — see the component. */}
      <TermsAcceptanceGate userEmail={userEmail} onDecline={handleSignOut} />
    </div>
  );
}
