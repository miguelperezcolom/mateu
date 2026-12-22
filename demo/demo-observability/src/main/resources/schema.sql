create table if not exists stock (sku varchar(32) primary key, name varchar(100), units int);
create table if not exists orders (id int auto_increment primary key, sku varchar(32), quantity int, placed_at timestamp default current_timestamp);
merge into stock key (sku) values ('MUG-001', 'Mateu mug', 42), ('TEE-002', 'Mateu T-shirt', 7), ('CAP-003', 'Mateu cap', 0);
