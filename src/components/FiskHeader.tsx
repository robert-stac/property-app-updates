import React, { useState } from "react";
import { Building2 } from "lucide-react";
import { useData } from "../context/DataContext";
import { getOrgBrandDisplayName } from "../utils/tenant";

interface FiskHeaderProps {
  documentTitle: string;
  subtitle?: string;
  issuedLabel?: string;
  /** Only show in print view when true (useful on pages that already have an interactive screen header). */
  printOnly?: boolean;
}

const FiskHeader: React.FC<FiskHeaderProps> = ({
  documentTitle,
  subtitle = "Property Management",
  issuedLabel,
  printOnly = false,
}) => {
  const { activeOrg } = useData();
  const [logoFailed, setLogoFailed] = useState(false);

  const isFounding = activeOrg.brandingMode === "founding";
  const displayName = getOrgBrandDisplayName(activeOrg);
  const logoSrc = isFounding ? "/fisk-logo.png" : activeOrg.logoDataUrl;
  const accentColor = activeOrg.primaryColor || "#132333";

  return (
    <header className={printOnly ? "hidden print:block" : "block"}>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-center gap-4 sm:gap-5">
          {logoSrc && !logoFailed ? (
            <img
              src={logoSrc}
              alt={`${displayName} Logo`}
              onError={() => setLogoFailed(true)}
              className="h-16 sm:h-20 w-auto max-w-[120px] object-contain shrink-0"
            />
          ) : (
            <div
              className="w-12 h-12 rounded-xl text-white flex items-center justify-center shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              <Building2 size={22} />
            </div>
          )}

          <div className="text-[11px] sm:text-xs leading-snug text-gray-800 space-y-0.5">
            {!isFounding && (
              <p className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-gray-900">
                {displayName}
              </p>
            )}
            {activeOrg.addressLines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            {activeOrg.contactLine && <p>{activeOrg.contactLine}</p>}
            {activeOrg.emailLine && <p>{activeOrg.emailLine}</p>}
            {!isFounding &&
              activeOrg.addressLines.length === 0 &&
              !activeOrg.contactLine &&
              !activeOrg.emailLine && (
                <p className="text-gray-500">Official Property Management Statement</p>
              )}
          </div>
        </div>

        <div className="sm:text-right shrink-0">
          <p
            className="text-xs font-extrabold uppercase tracking-wider"
            style={{ color: accentColor }}
          >
            {documentTitle}
          </p>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#9c7945] mt-0.5">
            {displayName} — {subtitle}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {issuedLabel ||
              `Issued: ${new Date().toLocaleDateString(undefined, { dateStyle: "medium" })}`}
          </p>
        </div>
      </div>

      {/* Double horizontal rule */}
      <div className="mt-3">
        <div className="h-[3px] bg-gray-900 w-full" />
        <div className="h-[1px] bg-gray-900 w-full mt-[2px]" />
      </div>
    </header>
  );
};

export default FiskHeader;
