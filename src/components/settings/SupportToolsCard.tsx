/**
 * Support tools — the administrator switch.
 * -----------------------------------------------------------
 * Deliberately quiet and deliberately last. It is visible to everybody, because
 * hiding it behind a gesture only an administrator is told about is a secret,
 * and a secret is a worse control than a request the server refuses.
 *
 * Turning it on makes an admin-only request. A 200 unlocks the surface; a 403
 * leaves the switch off with a sentence explaining that this account cannot use
 * it. Nothing about that path can be defeated from the client: every action the
 * switch reveals is authorised again, server-side, on every request. The switch
 * decides what to draw, not what is allowed.
 *
 * It is off by default even for administrators. Somebody working on their own
 * hotel's budget should not have "Delete plan" and "Take over" sitting next to
 * Publish for a whole afternoon.
 */

import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  Switch,
} from "@/components/ui";
import { useNavigate } from "react-router-dom";
import { useAdminTools } from "../../hooks/useAdminTools";

export default function SupportToolsCard() {
  const navigate = useNavigate();
  const admin = useAdminTools();
  const [refused, setRefused] = useState(false);

  const onToggle = async (next: boolean): Promise<void> => {
    setRefused(false);
    const applied = await admin.setEnabled(next);
    if (next && !applied) setRefused(true);
  };

  return (
    <Card variant="outlined" className="rounded-lg border-dashed">
      <CardContent>
        <span className="block text-overline font-bold uppercase text-muted">
          Administration
        </span>
        <h6 className="mb-2 text-h6 font-semibold">Support tools</h6>
        <Divider className="mb-4" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-body2 text-muted">
              Adds support controls to the Sync page — taking a lease on a plan,
              transferring ownership, archiving and deleting — and an estate view
              of every hotel, plan and audit entry. Only accounts with
              administrator access can turn this on, and every action still has to
              be allowed by the server when it runs.
            </p>

            {refused && (
              <Alert severity="info" className="mt-4">
                Not available for your account. Support tools need administrator
                access across the estate.
              </Alert>
            )}

            {admin.visible && (
              <Button
                size="small"
                variant="outlined"
                color="warning"
                className="mt-4 normal-case"
                onClick={() => navigate("/signed-in-landing/admin")}
              >
                Open estate administration
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1">
            {admin.probing && <CircularProgress size={16} />}
            <Switch
              checked={admin.visible}
              disabled={admin.probing}
              onChange={(event) => void onToggle(event.target.checked)}
              aria-label="Enable support tools"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
