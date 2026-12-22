import { useEffect, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";
import { toast } from "sonner";

/** Notification destination for /for-owners only, not published contact copy. */
export function OwnerInquirySettings({ site }: { site: Doc<"sites"> }) {
  const updateSite = useMutation(api.sites.updateSite);
  const [email, setEmail] = useState(site.ownerInquiryEmail ?? "");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!dirty) setEmail(site.ownerInquiryEmail ?? "");
  }, [site.ownerInquiryEmail, dirty]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await updateSite({ id: site._id, patch: { ownerInquiryEmail: email } });
      setDirty(false);
      toast.success("Owner rental review email saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save email");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="border rounded-xl p-5" onSubmit={save}>
      <h3 className="font-semibold">Owner rental review notifications</h3>
      <p className="text-sm text-muted-foreground mt-1 mb-4">
        Used only by the new Heritage /for-owners form. Other inquiries and
        published contact details stay unchanged. Leave blank to stop accepting
        rental review requests, with no fallback recipient.
      </p>
      <label htmlFor="heritage-owner-inquiry-email" className="block text-sm font-medium mb-1.5">
        Owner rental review email
      </label>
      <input
        id="heritage-owner-inquiry-email"
        type="email"
        maxLength={254}
        value={email}
        onChange={(event) => { setEmail(event.target.value); setDirty(true); }}
        disabled={saving}
        className="w-full px-3 py-2 border rounded-lg bg-background"
      />
      <button type="submit" disabled={saving || !dirty}
        className="mt-4 px-4 py-2 bg-primary text-primary-foreground rounded-lg font-semibold text-sm disabled:opacity-60">
        {saving ? "Saving…" : "Save owner rental review email"}
      </button>
    </form>
  );
}
