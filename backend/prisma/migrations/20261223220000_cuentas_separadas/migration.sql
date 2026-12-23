-- Cuentas separadas (23 dic): cada persona que paga su parte tiene su pedido, enlazado a la cuenta de la mesa
ALTER TABLE `Order` ADD COLUMN `splitFromId` INTEGER NULL;
CREATE INDEX `Order_splitFromId_idx` ON `Order`(`splitFromId`);
