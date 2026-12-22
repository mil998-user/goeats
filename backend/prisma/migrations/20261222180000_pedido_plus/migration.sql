-- Si el cliente era Plus al pedir (22 dic). Los pedidos anteriores quedan vacios
ALTER TABLE `Order` ADD COLUMN `isPlusOrder` BOOLEAN NULL;
