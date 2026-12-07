/**
 * The rendered terms text. Shared by the one-time acceptance gate and the
 * Settings card's "Review terms" dialog so the two can never drift apart.
 */

import { TERMS_SECTIONS, TERMS_VERSION } from "../../shared/legal/terms";

export default function TermsContent() {
  return (
    <div className="flex flex-col gap-5">
      {TERMS_SECTIONS.map((section) => (
        <div key={section.heading}>
          <h6 className="mb-1 text-subtitle2 font-bold">{section.heading}</h6>
          <p className="text-body2 text-muted">{section.body}</p>
        </div>
      ))}
      <span className="text-caption text-disabled">
        Terms version {TERMS_VERSION}
      </span>
    </div>
  );
}
