-- NULL retains the existing supplier-confirmation workflow.
ALTER TABLE availability_records ADD COLUMN stock_packs bigint CHECK (stock_packs >= 0);

CREATE TABLE stock_holds (
  quote_id uuid NOT NULL REFERENCES checkout_quotes(id),
  offer_id uuid NOT NULL REFERENCES supplier_offers(id),
  packs integer NOT NULL CHECK (packs > 0),
  state text NOT NULL DEFAULT 'held' CHECK (state IN ('held','committed','released')),
  PRIMARY KEY (quote_id,offer_id)
);
CREATE INDEX stock_holds_active ON stock_holds(offer_id,quote_id) WHERE state='held';
