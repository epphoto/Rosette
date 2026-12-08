-- When the creator last published changes to a gallery (delivered_at keeps the first publication), so the builder can
-- say "Changes published Dec 8" next to "Draft saved". Galleries published before this read as published at first delivery.
ALTER TABLE projects ADD COLUMN published_at BIGINT;
UPDATE projects SET published_at=delivered_at WHERE live IS NOT NULL;
-- The original inquiry as the prospect sent it, kept apart from the creator's own notes (which they edit freely):
-- inquiry: their message; inquiry_date: the date they asked for (an estimate, not a confirmed shoot).
-- Inquiries already received through the form copy their message and date across; their notes stay as they are.
ALTER TABLE opportunities ADD COLUMN inquiry TEXT NOT NULL DEFAULT '';
ALTER TABLE opportunities ADD COLUMN inquiry_date TEXT NOT NULL DEFAULT '';
UPDATE opportunities SET inquiry=notes, inquiry_date=shoot_date WHERE id IN (SELECT opportunity FROM form_submissions WHERE opportunity IS NOT NULL);
-- The original file's own dimensions. width/height stay the preview's (at most 1280 px), which galleries use for
-- layout; files processed before this keep 0 here and show their size labelled as preview dimensions.
ALTER TABLE assets ADD COLUMN original_width INTEGER NOT NULL DEFAULT 0;
ALTER TABLE assets ADD COLUMN original_height INTEGER NOT NULL DEFAULT 0;
