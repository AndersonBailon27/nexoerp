-- =====================================================================
--  NexoERP v3 · Detracciones (SPOT) en compras y cuenta del proveedor
--  en el Banco de la Nación. Idempotente: se puede ejecutar varias veces.
-- =====================================================================
alter table compras add column if not exists detraccion numeric(12,2);
alter table compras add column if not exists detraccion_pct numeric(5,2);
alter table compras add column if not exists detraccion_codigo text;
alter table compras add column if not exists detraccion_pagada boolean not null default false;
alter table proveedores add column if not exists cuenta_detraccion text;
