-- For compose.yaml only. Each service has its own database and can't open the other's.
CREATE ROLE gallery LOGIN PASSWORD 'demo-only-gallery-password';
CREATE ROLE orders LOGIN PASSWORD 'demo-only-orders-password';
CREATE DATABASE gallery OWNER gallery;
CREATE DATABASE orders OWNER orders;
REVOKE CONNECT ON DATABASE gallery, orders FROM PUBLIC;
