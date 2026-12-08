CREATE INDEX orders_operations_created ON orders (created_at) INCLUDE (state);
CREATE INDEX outbox_operations_active ON outbox_events (status, available_at) INCLUDE (lease_until)
  WHERE status IN ('pending', 'leased', 'dead');
CREATE INDEX audit_events_subject_cursor ON audit_events (subject_id, id DESC);
CREATE INDEX audit_events_action_cursor ON audit_events (action, id DESC);
