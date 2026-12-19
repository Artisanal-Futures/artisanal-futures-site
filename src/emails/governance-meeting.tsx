import { Button, Link, Section, Text } from "@react-email/components";

import { EmailLayout } from "./components/layout";
import { governanceEmailStyles } from "./governance-notification";

type GovernanceMeetingEmailProps = {
  variant: "confirmation" | "reminder";
  meetingTitle: string;
  timeRange: string;
  typeLabel: string;
  location: string | null;
  locationHints: string | null;
  onlineUrl: string | null;
  registrationCode: string | null;
  meetingUrl: string;
  calendarUrl: string;
  settingsUrl: string;
};

export function GovernanceMeetingEmail({
  variant,
  meetingTitle,
  timeRange,
  typeLabel,
  location,
  locationHints,
  onlineUrl,
  registrationCode,
  meetingUrl,
  calendarUrl,
  settingsUrl,
}: GovernanceMeetingEmailProps) {
  const title =
    variant === "confirmation"
      ? `You're registered for ${meetingTitle}`
      : `Reminder: ${meetingTitle} starts soon`;

  return (
    <EmailLayout
      previewText={title}
      businessName="Artisanal Futures"
      footerText="You get this email because you registered for an Artisanal Futures meeting."
    >
      <Text style={heading}>{title}</Text>

      <Section style={details}>
        <Text style={label}>When</Text>
        <Text style={value}>{timeRange}</Text>

        <Text style={label}>Format</Text>
        <Text style={value}>{typeLabel}</Text>

        {location && (
          <>
            <Text style={label}>Where</Text>
            <Text style={value}>{location}</Text>
            {locationHints && <Text style={value}>{locationHints}</Text>}
          </>
        )}

        {onlineUrl && (
          <>
            <Text style={label}>Join online</Text>
            <Text style={value}>
              <Link href={onlineUrl} style={styles.link}>
                {onlineUrl}
              </Link>
            </Text>
          </>
        )}

        {registrationCode && (
          <>
            <Text style={label}>Registration code</Text>
            <Text style={code}>{registrationCode}</Text>
          </>
        )}
      </Section>

      <Section style={styles.buttonSection}>
        <Button href={meetingUrl} style={styles.button}>
          View the meeting
        </Button>
      </Section>

      <Text style={styles.note}>
        <Link href={calendarUrl} style={styles.link}>
          Add it to your calendar
        </Link>
        {" · "}
        <Link href={settingsUrl} style={styles.link}>
          Notification settings
        </Link>
      </Text>
    </EmailLayout>
  );
}

const styles = governanceEmailStyles;
const heading = styles.heading;

const details = {
  backgroundColor: "#f9fafb",
  borderRadius: "8px",
  padding: "16px 20px",
  margin: "8px 0 0",
};

const label = {
  fontSize: "13px",
  fontWeight: "600",
  color: "#4b5563",
  margin: "12px 0 2px",
};

const value = {
  fontSize: "16px",
  lineHeight: "24px",
  color: "#1f2937",
  margin: "0",
};

const code = {
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  fontSize: "20px",
  fontWeight: "bold",
  letterSpacing: "2px",
  color: "#1f2937",
  margin: "0",
};
