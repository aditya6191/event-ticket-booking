-- Runs once, when the container starts with an empty data volume.
-- The development database (ticketing_dev) comes from POSTGRES_DB; this adds the test database.
-- The test suite only runs against a database whose name ends in _test.
CREATE DATABASE ticketing_test;
