-- Times are milliseconds since 1970, money is in cents.

-- One row for each checkout key a browser sent. It is written before anything else happens,
-- so the same checkout sent twice can only ever make one order.
create table checkouts (
  key        text primary key,
  order_id   text not null unique,
  mark       text,                             -- keyed hash of what was asked; erased with the buyer's details
  started_at bigint not null,
  done       boolean not null default false
);
create index checkouts_unfinished on checkouts (started_at) where not done;

create table orders (
  id            text primary key,
  state         text not null check (state in ('waiting', 'paid', 'cancelled')),
  placed_at     bigint not null,
  expires_at    bigint not null,
  paid_at       bigint,
  closed_at     bigint,                        -- when the last parcel was delivered, cancelled or returned
  needs_confirm boolean not null default false,
  pay           text not null,
  delivery_id   text not null,
  delivery_name text not null,
  currency      text not null,
  name text, email text, note text,
  street text, more text, city text, region text, postcode text, country text,
  forgotten     boolean not null default false,
  check (state <> 'paid' or paid_at is not null),
  check (not forgotten or num_nonnulls(name, email, note, street, more, city, region, postcode, country) = 0)
);
create index orders_newest on orders (placed_at desc, id desc);
create index orders_waiting on orders (expires_at) where state = 'waiting';
create index orders_to_forget on orders (closed_at) where not forgotten;

-- The sums of an order are always the sums of its parcels, so they are not stored twice.
create table parcels (
  id          text primary key,
  order_id    text not null references orders on delete cascade,
  number      int not null,
  artist_id   text not null,
  artist_name text not null,
  state       text not null check (state in ('waiting', 'new', 'packed', 'sent', 'delivered', 'cancelled', 'returned')),
  version     int not null default 1,
  placed_at   bigint not null,
  goods       bigint not null check (goods >= 0),
  delivery    bigint not null check (delivery >= 0),
  tax         bigint not null check (tax >= 0),
  total       bigint not null check (total = goods + delivery + tax),
  fee         bigint not null check (fee >= 0 and fee <= goods),
  refunded    bigint not null default 0 check (refunded >= 0 and refunded <= total),
  tracking    text not null default '',
  unique (order_id, artist_id),
  unique (order_id, number)
);
create index parcels_of_artist on parcels (artist_id, placed_at desc, id desc);
create index parcels_to_send on parcels (placed_at) where state in ('new', 'packed');

create table parcel_lines (
  parcel_id text not null references parcels on delete cascade,
  position  int not null,
  sku text not null, work_id text not null, title text not null, label text not null, image text not null,
  price bigint not null check (price >= 0),
  qty   int not null check (qty > 0),
  total bigint not null check (total = price * qty),
  primary key (parcel_id, position)
);

create table parcel_events (
  id        bigint generated always as identity primary key,
  parcel_id text not null references parcels on delete cascade,
  at        bigint not null,
  what      text not null,
  note      text not null default ''
);
create index parcel_events_of on parcel_events (parcel_id, id);

-- What still has to be told to the gallery or the payment provider. A row is written together with the change
-- that causes it and removed once the other side has answered, so nothing is lost when either side is away.
create table outbox (
  id       bigint generated always as identity primary key,
  target   text not null check (target in ('gallery', 'payments')),
  order_id text not null,
  job      text not null,
  due_at   bigint not null,
  attempts int not null default 0
);
create index outbox_due on outbox (target, due_at);
create index outbox_in_turn on outbox (target, order_id, id);

-- The practice payment provider's own books. No card number ever reaches them.
create table practice_payments (
  key    text primary key,
  amount bigint not null check (amount >= 0),
  state  text not null check (state in ('ask', 'approved', 'declined'))
);
create table practice_refunds (
  key     text primary key,
  payment text not null references practice_payments,
  amount  bigint not null check (amount > 0)
);
