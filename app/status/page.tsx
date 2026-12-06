import { LegalLayout } from "@/components/LegalLayout";
import { AdminStatus } from "@/components/AdminStatus";

export const metadata = { title: "Site status", robots: { index: false, follow: false } };

export default function StatusPage() {
  return (
    <LegalLayout title="Site status" note="For the person who runs this site. Shows which server settings are present and runs live checks. Never shows a setting's value.">
      <AdminStatus />
    </LegalLayout>
  );
}
