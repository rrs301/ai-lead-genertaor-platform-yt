import { SettingsNav } from "@/components/app/settings-nav";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="content-enter mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      <SettingsNav />
      {children}
    </div>
  );
}
