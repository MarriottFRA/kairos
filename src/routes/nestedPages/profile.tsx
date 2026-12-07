import React, { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Avatar, Card, CardContent, Divider, Button, Chip, CircularProgress, Alert, List, ListItem, ListItemText } from "@/components/ui";
import authService, { UserInfo, OUAccess } from "../../services/auth";
import AccountPortalActions from "../../components/account/AccountPortalActions";
import AccountPortalDialog from "../../components/account/AccountPortalDialog";

// `window.ipcApi` is declared once, globally, in src/global.d.ts.

function decodeJWT(token: string): any {
  try {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

function extractUser(user: any) {
  if (!user) return { name: "User", email: "" };
  const decoded = user.id_token ? decodeJWT(user.id_token) : null;
  const claims = decoded ?? user.claims ?? user.idTokenClaims ?? user.userinfo ?? user;
  const fullName = claims?.name || user.name;
  const firstName = claims?.given_name;
  const name = firstName ? String(firstName) : (fullName ? String(String(fullName).split(" ")[0]) : "User");
  const email = claims?.email || user.email || "";
  return { name, email };
}

export default function Profile() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [ouAccess, setOuAccess] = useState<OUAccess[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [portalDialogOpen, setPortalDialogOpen] = useState(false);

  useEffect(() => {
    const fetchUserData = async () => {
      try {
        setLoading(true);
        setError(null);

        // Fetch user info
        const userInfo = await authService.getCurrentUser();
        setUser(userInfo);

        // Fetch OU access
        const access = await authService.getUserOUAccess();
        setOuAccess(access);
      } catch (err: any) {
        console.error('Failed to load profile data:', err);
        setError(err.message || 'Failed to load profile data');
      } finally {
        setLoading(false);
      }
    };
    fetchUserData();
  }, []);

  const email = user?.email || '';
  const initials = email ? email.substring(0, 2).toUpperCase() : 'U';

  if (loading) {
    return (
      <div className="mx-auto flex max-w-[900px] justify-center p-8">
        <CircularProgress />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-[900px] p-4">
        <Alert severity="error">{error}</Alert>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[900px]">
      <Card variant="outlined" className="mb-4 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <CardContent>
          <div className="flex flex-col items-start gap-4 min-[600px]:flex-row min-[600px]:items-center">
            <Avatar className="size-16 bg-primary font-bold dark:bg-primary">
              {initials}
            </Avatar>
            <div className="min-w-0 flex-1">
              <h6 className="text-h6 font-bold leading-[1.2]">{email}</h6>
              <p className="text-body2 text-muted">User ID: {user?.id}</p>
              <div className="mt-2 flex gap-2">
                <Chip size="small" color="success" variant="outlined" label="Active User" />
                <Chip size="small" variant="outlined" label="Member since 2025" />
              </div>
            </div>
            {/* Profile details are owned by the Atlas portal — the desktop app
                has no API surface to edit them, so link out rather than showing
                controls that can never work. */}
            <Button
              variant="contained"
              startIcon={<ExternalLink />}
              onClick={() => setPortalDialogOpen(true)}
            >
              Manage on Atlas
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card variant="outlined" className="mb-4 rounded-lg">
        <CardContent>
          <h6 className="mb-2 text-subtitle1 font-bold">Account Details</h6>
          <Divider className="mb-4" />
          <div className="flex flex-col gap-3">
            <div>
              <span className="text-caption text-muted">Email</span>
              <p className="text-body1">{email || "—"}</p>
            </div>
            <div>
              <span className="text-caption text-muted">User ID</span>
              <p className="text-body1">{user?.id || "—"}</p>
            </div>
            <div>
              <span className="text-caption text-muted">Status</span>
              <p className="text-body1">Active</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card variant="outlined" className="rounded-lg">
        <CardContent>
          <h6 className="mb-2 text-subtitle1 font-bold">OU Access</h6>
          <Divider className="mb-4" />
          {ouAccess.length === 0 ? (
            // The moment a user most needs to ask for access — don't leave it
            // as a statement of fact.
            <div className="flex flex-col items-start gap-4">
              <p className="text-body2 text-muted">
                You don't have access to any hotels yet. Request the hotels and
                departments you need on the Atlas portal.
              </p>
              <AccountPortalActions label="Request access" />
            </div>
          ) : (
            <List dense>
              {ouAccess.map((access) => (
                <ListItem key={access.id} className="px-0">
                  <ListItemText
                    primary={
                      <span className="flex items-center gap-2">
                        <span className="text-body1">{access.ou}</span>
                        <Chip
                          size="small"
                          label={access.access_level}
                          color={access.is_active ? "success" : "default"}
                          variant="outlined"
                        />
                      </span>
                    }
                    secondary={
                      <span className="text-caption text-muted">
                        Granted: {new Date(access.granted_at).toLocaleDateString()}
                        {access.expires_at && ` • Expires: ${new Date(access.expires_at).toLocaleDateString()}`}
                      </span>
                    }
                  />
                </ListItem>
              ))}
            </List>
          )}
        </CardContent>
      </Card>
      <AccountPortalDialog
        open={portalDialogOpen}
        onClose={() => setPortalDialogOpen(false)}
        title="Manage your account"
        actionLabel="Open Atlas portal"
      />
    </div>
  );
}
