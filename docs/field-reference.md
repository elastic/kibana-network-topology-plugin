# Field Reference & ECS Compliance

This document describes every Elasticsearch field the plugin reads or writes,
its ECS compliance status, mapping type, and expected values.

## ECS Status Key

| Badge | Meaning |
|-------|---------|
| **Core ECS** | Defined in the [Elastic Common Schema](https://www.elastic.co/guide/en/ecs/current/index.html) and used as specified |
| **ECS ext.** | Uses an ECS-defined namespace but with values that extend beyond the official spec |
| **Custom** | No ECS equivalent — SNMP-specific data for which ECS does not define field sets |

---

## Connections View Fields

The Connections view aggregates over **any** index pattern selected in the data view picker. The fields below are the ones the built-in field-pair presets target, and the ones the node flyout uses to build Security app deep links. All are standard ECS fields — they are **not** written by this plugin.

| Field | Type | ECS Status | Connections role | Security deep link |
|-------|------|-----------|------------------|--------------------|
| `source.ip` | ip | Core ECS | Left-hand side of the default `source.ip → destination.ip` pair | `app/security/network/ip/<value>/source/` |
| `destination.ip` | ip | Core ECS | Right-hand side of the default pair | `app/security/network/ip/<value>/destination/` |
| `client.ip` | ip | Core ECS | Left-hand side of the `client.ip → server.ip` preset | `app/security/network/ip/<value>/source/` |
| `server.ip` | ip | Core ECS | Right-hand side of the `client.ip → server.ip` preset | `app/security/network/ip/<value>/destination/` |
| `destination.port` | long | Core ECS | Right-hand side of the `source.ip → destination.port` preset — reveals scanner fan-out and service reach | *(no Security deep link for ports)* |
| `host.name` | keyword | Core ECS | Left-hand side of the `host.name → destination.ip` preset; also used as a right-hand side | `app/security/hosts/name/<value>/` |
| `user.name` | keyword | Core ECS | Left-hand side of the `user.name → host.name` preset | `app/security/users/name/<value>/` |
| `network.bytes` | long | Core ECS | Summed per link via a `sum` sub-aggregation; drives link-width scaling | — |
| `network.packets` | long | Core ECS | Summed per link via a `sum` sub-aggregation | — |

> **Free-form pivoting.** Both field selectors in the Connections toolbar accept any aggregatable `ip`, `keyword`, or `long` field — the presets above are convenience shortcuts, not restrictions. The Security deep link in the flyout is only rendered when the active field matches one of the known ECS names in the table above; custom field names show the node ID as plain text.

> **`multi_terms` is deliberately not used.** Nested `terms` aggregations are used instead. `multi_terms` materialises a composite key for every left×right combination and cannot use global ordinals, making it impractical on realistic flow data volumes.

> **Group by (diversity field).** When a "Group by" field is configured in the toolbar, a three-level `terms` aggregation is used: `group → source → destination`. Source nodes are prefixed with `{group}::` internally so that the same IP address (e.g. `172.18.0.1`) in two different Docker networks appears as two distinct nodes coloured differently. Destination nodes remain ungrouped and are shared across groups, making cross-group communication naturally visible. The group field can be any aggregatable field — common choices: `observer.hostname`, `network.site`, or a customer-defined site/tenant identifier. Keep "Max groups" low (≤ 20) to avoid Elasticsearch `too_many_buckets_exception` errors.

---

## Base Fields

| Field | Type | ECS Status | Description | Example |
|-------|------|-----------|-------------|---------|
| `@timestamp` | date | Core ECS | Document timestamp — when the SNMP poll was collected | `2024-01-01T12:00:00.000Z` |

---

## `host.*` — Device Identity

ECS `host` fields identify the monitored network device.

| Field | Type | ECS Status | Description | Example |
|-------|------|-----------|-------------|---------|
| `host.name` | keyword | Core ECS | Device hostname (SNMP `sysName`) | `hq-core-rtr-01` |
| `host.ip` | ip | Core ECS | Primary management IP address | `10.1.1.2` |
| `host.mac` | keyword | Core ECS | Primary MAC address | `aa:bb:cc:dd:ee:01` |
| `host.geo.location` | geo_point | Core ECS | Device position, used by the Geographic Map. Optional: when absent the device inherits its site's stored coordinates. Accepts `{lat, lon}`, `"lat,lon"`, `[lon, lat]` or WKT `POINT (lon lat)`. | `{ "lat": 38.9, "lon": -77.04 }` |
| `host.type` | keyword | ECS ext. | Device category — set explicitly in the Logstash/Telegraf collector config. The ingest pipeline can infer it from `observer.sys_descr` as a fallback when unset. | `router`, `switch`, `firewall`, `server`, `ap`, `unknown` |

---

## `observer.*` — Device Classification

ECS `observer` fields describe the network device as the observed system.

| Field | Type | ECS Status | Description | Example |
|-------|------|-----------|-------------|---------|
| `observer.vendor` | keyword | Core ECS | Vendor name — auto-detected from `observer.sys_descr` by the ingest pipeline | `Cisco`, `Juniper`, `Palo Alto`, `Arista`, `Fortinet`, `HPE`, `Aruba` |
| `observer.sys_descr` | text | Core ECS | Raw SNMP `sysDescr` string — the ingest pipeline uses this to populate `observer.vendor` and `host.type` | `Cisco IOS XR Software, ASR 9000 Series Router` |
| `observer.os.full` | keyword | Core ECS | Full OS version string | `IOS-XR 7.3.2`, `Junos 22.1R1` |

---

## `network.*` — Location & Role Metadata

These fields provide hierarchical location context for the device. The ECS `network`
field set covers protocol/transport data; the site/building/role fields below are
justified custom extensions within that namespace.

| Field | Type | ECS Status | Description | Example |
|-------|------|-----------|-------------|---------|
| `network.site` | keyword | ECS ext. | Site or datacenter identifier. Defaults to `Ungrouped` if absent (set by ingest pipeline). | `HQ-DC1`, `Branch-NYC`, `Branch-CHI` |
| `network.building` | keyword | ECS ext. | Building within the site | `Main`, `Annex`, `Tower-B` |
| `network.role` | keyword | ECS ext. | Network tier — used for topology hierarchy. Controls the vertical position of nodes in the topology map. | `core`, `distribution`, `access`, `server` |

---

## `interface.*` — SNMP Interface Metrics (Custom)

No ECS field set covers SNMP interface MIB (IF-MIB, RFC 2863) data.
These fields are plugin-defined under a consistent `interface.*` namespace.

| Field | Type | ECS Status | SNMP MIB OID | Description | Example |
|-------|------|-----------|--------------|-------------|---------|
| `interface.name` | keyword | Custom | `ifDescr` (1.3.6.1.2.1.2.2.1.2) | Interface name | `Gi0/0/0`, `eth0`, `xe-0/0/0` |
| `interface.speed` | long | Custom | `ifSpeed` (1.3.6.1.2.1.2.2.1.5) | Interface speed in bits/sec | `10000000000` (10 Gbps) |
| `interface.status.admin` | keyword | Custom | `ifAdminStatus` (1.3.6.1.2.1.2.2.1.7) | Administrative status | `up`, `down` |
| `interface.status.oper` | keyword | Custom | `ifOperStatus` (1.3.6.1.2.1.2.2.1.8) | Operational status | `up`, `down`, `testing` |
| `interface.traffic.in.bytes` | long | Custom | `ifInOctets` (1.3.6.1.2.1.2.2.1.10) | Cumulative inbound bytes | `125000000` |
| `interface.traffic.out.bytes` | long | Custom | `ifOutOctets` (1.3.6.1.2.1.2.2.1.16) | Cumulative outbound bytes | `87500000` |
| `interface.errors.in` | long | Custom | `ifInErrors` (1.3.6.1.2.1.2.2.1.14) | Inbound error count | `0` |
| `interface.errors.out` | long | Custom | `ifOutErrors` (1.3.6.1.2.1.2.2.1.20) | Outbound error count | `0` |

> **Note:** These are cumulative counters (not rates). If you need bits/sec, compute
> the delta between two consecutive polls in your collector or with a Kibana scripted field.

---

## `arp.*` — ARP Table Entries (Custom)

Populated from the IP-MIB `ipNetToMediaTable` (RFC 1213, OID `1.3.6.1.2.1.4.22`).
Used to infer layer-3 adjacency in the topology map.

| Field | Type | ECS Status | SNMP MIB OID | Description | Example |
|-------|------|-----------|--------------|-------------|---------|
| `arp.ip_addr` | ip | Custom | `ipNetToMediaNetAddress` (.4) | ARP neighbor IP address | `10.1.1.3` |
| `arp.mac_addr` | keyword | Custom | `ipNetToMediaPhysAddress` (.2) | ARP neighbor MAC address | `aa:bb:cc:dd:ee:02` |
| `arp.interface_index` | integer | Custom | `ipNetToMediaIfIndex` (.1) | Interface on which the ARP entry was learned | `1` |

---

## `mac_table.*` — MAC Forwarding Table Entries (Custom)

Populated from the BRIDGE-MIB `dot1dTpFdbTable` (RFC 1493, OID `1.3.6.1.2.1.17.4.3`).
Used to infer layer-2 adjacency between switches in the topology map.

| Field | Type | ECS Status | SNMP MIB OID | Description | Example |
|-------|------|-----------|--------------|-------------|---------|
| `mac_table.mac_addr` | keyword | Custom | `dot1dTpFdbAddress` (.1) | MAC address in forwarding table | `aa:bb:cc:dd:ee:05` |
| `mac_table.port_index` | integer | Custom | `dot1dTpFdbPort` (.2) | Bridge port on which this MAC was seen | `2` |
| `mac_table.status` | keyword | Custom | `dot1dTpFdbStatus` (.3) | Entry type | `learned`, `static`, `mgmt` |

---

## `ip_addr.*` — IP Address Table Entries (Custom)

Populated from the IP-MIB `ipAddrTable` (RFC 1213, OID `1.3.6.1.2.1.4.20`).
Used to determine which network segments (CIDRs) each device participates in.

| Field | Type | ECS Status | SNMP MIB OID | Description | Example |
|-------|------|-----------|--------------|-------------|---------|
| `ip_addr.address` | ip | Custom | `ipAdEntAddr` (.1) | Interface IP address — used for CIDR-based segment lookups | `192.168.10.1` |
| `ip_addr.netmask` | keyword | Custom | `ipAdEntNetMask` (.3) | Interface subnet mask | `255.255.255.0` |
| `ip_addr.network` | keyword | Custom | *computed* | CIDR block derived from address & netmask — used for segment grouping | `192.168.10.0/24` |
| `ip_addr.prefix_length` | integer | Custom | *computed* | Prefix length derived from netmask | `24` |
| `ip_addr.if_index` | integer | Custom | `ipAdEntIfIndex` (.2) | Interface index linking this IP to an interface row | `3` |

> **Note:** Loopback (127.x), link-local (169.254.x), multicast (≥224), and unspecified (0.x)
> addresses are filtered out at collection time.

---

## `bgp_peer.*` — BGP Peer Sessions (Custom)

Populated from the BGP4-MIB `bgpPeerTable` (RFC 4273, OID `1.3.6.1.2.1.15.3`).
Used to display BGP peering sessions and create logical overlay links on the topology map.

| Field | Type | ECS Status | SNMP MIB OID | Description | Example |
|-------|------|-----------|--------------|-------------|---------|
| `bgp_peer.remote_ip` | ip | Custom | `bgpPeerRemoteAddr` (.7) | BGP peer remote IP address | `198.51.100.1` |
| `bgp_peer.remote_asn` | long | Custom | `bgpPeerRemoteAs` (.9) | Remote autonomous system number | `3356` |
| `bgp_peer.local_asn` | long | Custom | `bgpLocalAs` (1.3.6.1.2.1.15.2) | Local autonomous system number | `65000` |
| `bgp_peer.peer_state` | keyword | Custom | `bgpPeerState` (.2) | BGP FSM state | `Established`, `Idle`, `Active` |
| `bgp_peer.prefixes_received` | long | Custom | *vendor-specific* | Prefixes received from this peer (not in standard BGP4-MIB) | `920000` |
| `bgp_peer.prefixes_sent` | long | Custom | *vendor-specific* | Prefixes advertised to this peer | `12` |
| `bgp_peer.uptime_seconds` | long | Custom | `bgpPeerFsmEstablishedTime` (.16) | Seconds since the session was established | `2592000` |
| `bgp_peer.in_updates` | long | Custom | `bgpPeerInUpdates` (.10) | BGP UPDATE messages received | `45000` |
| `bgp_peer.out_updates` | long | Custom | `bgpPeerOutUpdates` (.11) | BGP UPDATE messages sent | `1200` |

> **Note:** Prefix counts (`prefixes_received`, `prefixes_sent`) are NOT part of the standard BGP4-MIB.
> They are available in vendor-specific MIBs (e.g., Cisco CISCO-BGP4-MIB, Juniper jnxBgpM2PrefixCounters)
> or BGP4-MIB-V2 (draft). The Logstash filter sets these to 0 when unavailable.

---

## `ospf_neighbor.*` — OSPF Neighbor Adjacencies (Custom)

Populated from the OSPF-MIB `ospfNbrTable` (RFC 4750, OID `1.3.6.1.2.1.14.10`).
Used to display OSPF adjacency state and create interior routing links on the topology map.

| Field | Type | ECS Status | SNMP MIB OID | Description | Example |
|-------|------|-----------|--------------|-------------|---------|
| `ospf_neighbor.neighbor_ip` | ip | Custom | `ospfNbrIpAddr` (.1) | OSPF neighbor IP address | `10.1.1.2` |
| `ospf_neighbor.router_id` | ip | Custom | `ospfNbrRtrId` (.3) | Neighbor's OSPF router ID | `10.1.1.2` |
| `ospf_neighbor.state` | keyword | Custom | `ospfNbrState` (.6) | OSPF FSM adjacency state | `Full`, `2-Way`, `Down` |
| `ospf_neighbor.area_id` | keyword | Custom | *from OID index* | OSPF area identifier | `0.0.0.0` (backbone) |
| `ospf_neighbor.priority` | integer | Custom | `ospfNbrPriority` (.5) | DR election priority | `1` |
| `ospf_neighbor.dead_timer` | integer | Custom | *configured* | Dead interval in seconds | `40` |
| `ospf_neighbor.retrans_count` | integer | Custom | `ospfNbrEvents` (.7) | Number of state change events | `3` |

> **Note:** OSPF state values: 1=Down, 2=Attempt, 3=Init, 4=2-Way, 5=ExStart, 6=Exchange, 7=Loading, 8=Full.
> "Full" means fully adjacent (exchanged LSDBs). "2-Way" is normal for DROther routers on broadcast segments.

---

## Document Types

A single SNMP poll cycle produces **six document types** per device,
all indexed into the `logs-snmp.topology-default` data stream:

| Document type | Distinguishing field | Purpose |
|---------------|----------------------|---------|
| Interface metrics | `interface.name` present | Per-interface status, speed, traffic, errors |
| ARP entry | `arp.mac_addr` present | Layer-3 neighbor discovery |
| MAC table entry | `mac_table.mac_addr` present | Layer-2 forwarding topology |
| IP address entry | `ip_addr.address` present | Interface IPs and subnet membership for segment views |
| BGP peer session | `bgp_peer.remote_ip` present | BGP peering state, AS numbers, prefix counts, uptime |
| OSPF neighbor | `ospf_neighbor.neighbor_ip` present | OSPF adjacency state, router ID, area, priority |

All six share the same `host.*`, `observer.*`, and `network.*` fields to identify
which device the data belongs to.

---

## Ingest Pipeline: `snmp-device-enrichment`

The pipeline performs the following on every incoming document:

1. **Device type default** — sets `host.type = "unknown"` if the field is absent
2. **Site default** — sets `network.site = "Ungrouped"` if the field is absent
3. **Device type inference** (fallback) — if `host.type` is still `"unknown"`, keyword match on
   `observer.sys_descr` → sets `host.type` (router, switch, firewall, ap, server).
   This is a best-effort fallback; setting `host.type` explicitly in the collector config is preferred.
4. **Vendor detection** — regex match on `observer.sys_descr` → sets `observer.vendor`
   (covers Cisco, Juniper, Arista, Fortinet, Palo Alto, HPE, Aruba)

The pipeline is created by `scripts/setup_elasticsearch.sh`.

---

## Geographic Map — Locations Index

The Geographic Map places each polled device using the first match of:

1. a **device override** stored in the locations index (`kind: device`, `name` = `host.name`);
2. the device's own `host.geo.location` from SNMP data (latest document in the time range);
3. the **site location** stored in the locations index (`kind: site`, `name` = `network.site`).

Devices with no match are listed as *unplaced*, and links with an unplaced end are hidden. Locations are resolved at query time, so correcting a site's coordinates moves its devices immediately.

The hidden index `.network-topology-locations` is created with an explicit mapping (`kind`, `name`, `location` geo_point, `updated_at`) the first time someone saves a location. It is created as the saving user, because Kibana's internal user cannot create arbitrary indices on a secured cluster. Access uses ordinary Elasticsearch index privileges on that index (name it explicitly in the role, since dot-prefixed indices are hidden): `read` to see stored locations, and `create_index` plus `write` to save them. Without `read`, the map still shows device-reported positions. A missing index is treated as an empty store.

### Managing locations in the UI

The **Management** tab's **Locations** section lists stored locations alongside the sites seen in the data, so a site with devices but no coordinates appears as *Not mapped* and can be filled in with **Set location**. From there you can add or edit a site or a device override, remove one, and import or export CSV. A "latitude, longitude" pair pasted into either coordinate box fills both.

CSV import takes one location per row, either `name,lat,lon` (a site) or `kind,name,lat,lon` where `kind` is `site` or `device`. A header row is optional and its columns may be in any order (`kind`, `name`/`site`/`device`, `lat`/`latitude`, `lon`/`lng`/`longitude`). Comma- or tab-separated text works, so a spreadsheet paste is fine. Rows that fail validation are skipped and listed with their line numbers, a repeated kind and name uses the last row, and the preview says how many existing entries would be replaced. Export writes the same format; names a spreadsheet could run as formulas are prefixed with an apostrophe, which import removes.

| Endpoint | Purpose |
|----------|---------|
| `GET /api/network_topology/geo` | Placed devices, links and the unplaced list |
| `GET /api/network_topology/geo/locations` | List stored locations |
| `PUT /api/network_topology/geo/locations` | Upsert up to 5000 `{ kind, name, lat, lon }` entries (single edit or bulk load) |
| `DELETE /api/network_topology/geo/locations?kind=&name=` | Remove one entry |
