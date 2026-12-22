import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";
import { toast } from "sonner";

/** Site-only visibility. Unchecking never deactivates inventory or bookings. */
export function CommunityVisibility({ site }: { site: Doc<"sites"> }) {
  const communities = useQuery(api.communities.list, {});
  const updateSite = useMutation(api.sites.updateSite);
  const [excluded, setExcluded] = useState(site.excludedCommunitySlugs ?? []);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // External saves refresh the control, but must not overwrite unsaved edits.
  useEffect(() => {
    if (!dirty) setExcluded(site.excludedCommunitySlugs ?? []);
  }, [site.excludedCommunitySlugs, dirty]);

  async function save() {
    setSaving(true);
    try {
      await updateSite({
        id: site._id,
        patch: { excludedCommunitySlugs: excluded },
      });
      setDirty(false);
      toast.success(`${site.name} community visibility saved`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save visibility");
    } finally {
      setSaving(false);
    }
  }

  const eligible = communities?.filter((community) =>
    site.scopeMode === "all" || (site.communitySlugs ?? []).includes(community.slug));

  return (
    <section className="border rounded-xl p-5" aria-label={`${site.name} community visibility`}>
      <h3 className="font-semibold">Community visibility</h3>
      <p className="text-sm text-muted-foreground mt-1 mb-4">
        Choose which communities appear on {site.name} only. Hidden communities
        and their properties stay in management. Existing bookings, ownership,
        and Hostaway records are not changed. Recheck a community to restore it.
      </p>
      {eligible === undefined ? <p className="text-sm">Loading communities…</p> : (
        <CommunityVisibilityOptions
          siteName={site.name}
          communities={eligible}
          excluded={excluded}
          disabled={saving}
          onChange={(slug, visible) => {
            setExcluded((current) => visible
              ? current.filter((value) => value !== slug)
              : [...current, slug]);
            setDirty(true);
          }}
        />
      )}
      <button
        type="button"
        onClick={save}
        disabled={saving || !dirty || eligible === undefined}
        className="mt-4 px-4 py-2 bg-primary text-primary-foreground rounded-lg font-semibold text-sm disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save community visibility"}
      </button>
    </section>
  );
}

/** Pure checkbox view, also used by synthetic render regression tests. */
export function CommunityVisibilityOptions({
  siteName, communities, excluded, disabled, onChange,
}: {
  siteName: string;
  communities: Array<Pick<Doc<"communities">, "_id" | "name" | "slug">>;
  excluded: string[];
  disabled: boolean;
  onChange: (slug: string, visible: boolean) => void;
}) {
  return (
    <fieldset disabled={disabled} className="grid sm:grid-cols-2 gap-2">
      <legend className="sr-only">Visible communities on {siteName}</legend>
      {communities.map((community) => (
        <label key={community._id} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!excluded.includes(community.slug)}
            onChange={(event) => onChange(community.slug, event.target.checked)}
          />
          {community.name}
        </label>
      ))}
    </fieldset>
  );
}
