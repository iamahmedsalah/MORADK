SELECT jsonb_build_object(
  'migrations', (SELECT jsonb_agg(jsonb_build_array(name, checksum) ORDER BY name) FROM schema_migrations),
  'organizations', (SELECT count(*) FROM organizations),
  'deletedAccounts', (SELECT count(*) FROM users WHERE deleted_at IS NOT NULL),
  'orders', (SELECT count(*) FROM orders),
  'orderLines', (SELECT count(*) FROM order_lines),
  'salesMinor', (SELECT COALESCE(sum(total_minor), 0) FROM orders),
  'orderSample', (SELECT jsonb_agg(md5(id::text || snapshot::text) ORDER BY id) FROM (
    SELECT id, snapshot FROM orders ORDER BY created_at DESC, id LIMIT 25
  ) recent),
  'auditEvents', (SELECT count(*) FROM audit_events),
  'outboxByStatus', (SELECT jsonb_object_agg(status, amount) FROM (
    SELECT status, count(*) AS amount FROM outbox_events GROUP BY status
  ) jobs)
) AS restore_summary;
