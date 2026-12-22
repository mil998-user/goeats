-- Venta unica (22 dic): todo pedido vendido crea una venta, tambien los de la app.
-- Las ventas anteriores quedan como REGISTER (cobradas en caja)
ALTER TABLE `Sale`
  MODIFY `cashSessionId` INTEGER NULL,
  ADD COLUMN `channel` ENUM('REGISTER', 'TAKEOUT', 'DELIVERY') NOT NULL DEFAULT 'REGISTER',
  ADD COLUMN `paymentTransfer` DECIMAL(10, 2) NOT NULL DEFAULT 0;

-- Efectivo que deja el motorizado: uno por pedido. Sin caja abierta espera a la siguiente
ALTER TABLE `Income`
  MODIFY `cashSessionId` INTEGER NULL,
  ADD COLUMN `orderId` INTEGER NULL;
CREATE UNIQUE INDEX `Income_orderId_key` ON `Income`(`orderId`);
ALTER TABLE `Income` ADD CONSTRAINT `Income_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Pedido que gasto el insumo
ALTER TABLE `InventoryMovement` ADD COLUMN `orderId` INTEGER NULL;
ALTER TABLE `InventoryMovement` ADD CONSTRAINT `InventoryMovement_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Comprobante interno de las ventas de la app
INSERT INTO `DocumentType` (`name`, `code`)
SELECT 'TICKET', '09' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `DocumentType` WHERE `name` = 'TICKET');
