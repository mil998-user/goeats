-- Lo que el cliente eligio en cada plato (22 dic): JSON con grupo, nombre y precio extra. Los pedidos anteriores quedan vacios
ALTER TABLE `OrderItem` ADD COLUMN `choices` TEXT NULL;
