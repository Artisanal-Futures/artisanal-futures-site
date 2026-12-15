import { Button, Link, Section, Text } from "@react-email/components";

import { EmailLayout } from "./components/layout";

type GovernanceNotificationEmailProps = {
  title: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  settingsUrl: string;
};

export function GovernanceNotificationEmail({
  title,
  body,
  ctaLabel,
  ctaUrl,
  settingsUrl,
}: GovernanceNotificationEmailProps) {
  return (
    <EmailLayout
      previewText={title}
      businessName="Artisanal Futures"
      footerText="You get this email because you take part in Artisanal Futures governance."
    >
      <Text style={heading}>{title}</Text>
      <Text style={paragraph}>{body}</Text>

      <Section style={buttonSection}>
        <Button href={ctaUrl} style={button}>
          {ctaLabel}
        </Button>
      </Section>

      <Text style={note}>
        Choose which emails you get on your{" "}
        <Link href={settingsUrl} style={link}>
          notification settings
        </Link>{" "}
        page.
      </Text>
    </EmailLayout>
  );
}

export const governanceEmailStyles = {
  heading: {
    fontSize: "22px",
    fontWeight: "bold",
    lineHeight: "30px",
    color: "#1f2937",
    marginBottom: "16px",
  },
  paragraph: {
    fontSize: "16px",
    lineHeight: "24px",
    color: "#374151",
    marginBottom: "16px",
  },
  buttonSection: {
    textAlign: "center" as const,
    marginTop: "28px",
    marginBottom: "24px",
  },
  button: {
    backgroundColor: "#1f2937",
    borderRadius: "8px",
    color: "#ffffff",
    fontSize: "16px",
    fontWeight: "600",
    textDecoration: "none",
    textAlign: "center" as const,
    display: "inline-block",
    padding: "12px 28px",
  },
  note: {
    fontSize: "14px",
    lineHeight: "20px",
    color: "#4b5563",
    textAlign: "center" as const,
    marginTop: "24px",
  },
  link: {
    color: "#1f2937",
    textDecoration: "underline",
  },
};

const { heading, paragraph, buttonSection, button, note, link } =
  governanceEmailStyles;
