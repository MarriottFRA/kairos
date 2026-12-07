import React from "react";
import { CircleHelp, FileText, Info, Mail } from "lucide-react";
import {
  Card,
  CardContent,
  Divider,
  Button,
  Link,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
} from "@/components/ui";

export default function HelpSupport() {
  const supportEmail = "emeapowerBIsupport@marriott.com";

  return (
    <div className="mx-auto max-w-[800px]">
      <h4 className="mb-6 text-h4 font-semibold">Help &amp; Support</h4>
      {/* Contact Support */}
      <Card variant="outlined" className="mb-4 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <CardContent>
          <div className="mb-4 flex items-center gap-2">
            <Mail className="text-primary" />
            <h6 className="text-h6 font-semibold">Contact Support</h6>
          </div>
          <Divider className="mb-6" />

          <p className="mb-4 text-body1">
            Need help? Our support team is here to assist you with any questions or issues.
          </p>

          <Button
            variant="contained"
            startIcon={<Mail />}
            href={`mailto:${supportEmail}`}
            className="rounded normal-case"
          >
            Email Support
          </Button>

          <p className="mt-4 text-body2 text-muted">
            Email: <Link href={`mailto:${supportEmail}`}>{supportEmail}</Link>
          </p>
        </CardContent>
      </Card>
      {/* Required Import Files */}
      <Card variant="outlined" className="mb-4 rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <CardContent>
          <div className="mb-4 flex items-center gap-2">
            <FileText className="text-primary" />
            <h6 className="text-h6 font-semibold">Required Import Files</h6>
          </div>
          <Divider className="mb-6" />

          <p className="mb-4 text-body1">
            The following files are required for data import. Detailed instructions on how to obtain and format these files will be provided soon.
          </p>

          <List>
            <ListItem className="px-0">
              <ListItemIcon>
                <Info className="fg-alpha-54 dark:text-fg" />
              </ListItemIcon>
              <ListItemText
                primary="Financial Data File"
                secondary="Details coming soon..."
              />
            </ListItem>
            <ListItem className="px-0">
              <ListItemIcon>
                <Info className="fg-alpha-54 dark:text-fg" />
              </ListItemIcon>
              <ListItemText
                primary="Room Revenue File"
                secondary="Details coming soon..."
              />
            </ListItem>
            <ListItem className="px-0">
              <ListItemIcon>
                <Info className="fg-alpha-54 dark:text-fg" />
              </ListItemIcon>
              <ListItemText
                primary="Statistics File"
                secondary="Details coming soon..."
              />
            </ListItem>
          </List>

          <p className="mt-4 text-body2 italic text-muted">
            This section will be updated with detailed file specifications and instructions.
          </p>
        </CardContent>
      </Card>
      {/* FAQ / Getting Started */}
      <Card variant="outlined" className="rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <CardContent>
          <div className="mb-4 flex items-center gap-2">
            <CircleHelp className="text-primary" />
            <h6 className="text-h6 font-semibold">Getting Started</h6>
          </div>
          <Divider className="mb-6" />

          <p className="mb-4 text-body1">
            New to Kairos? Here are some quick tips to get you started:
          </p>

          <List>
            <ListItem className="px-0">
              <ListItemText
                primary="1. Select your hotel"
                secondary="Go to Settings and select your hotel from the dropdown menu."
              />
            </ListItem>
            <ListItem className="px-0">
              <ListItemText
                primary="2. Sync your data"
                secondary="Use the Data Synchronization options in Settings to sync mapping configurations and tables."
              />
            </ListItem>
            <ListItem className="px-0">
              <ListItemText
                primary="3. Import your files"
                secondary="Navigate to Data Import to upload your financial data files."
              />
            </ListItem>
            <ListItem className="px-0">
              <ListItemText
                primary="4. Review and validate"
                secondary="Check your data in the Validations section before finalizing."
              />
            </ListItem>
          </List>
        </CardContent>
      </Card>
    </div>
  );
}
