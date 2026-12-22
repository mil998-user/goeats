-- El cliente paga el envio al motorizado al recibir (22 dic). Los pedidos anteriores quedan en false
ALTER TABLE `Order` ADD COLUMN `shippingPaidToDriver` BOOLEAN NOT NULL DEFAULT false;

-- Cada movimiento de la billetera guarda su pedido
ALTER TABLE `WalletTransaction` ADD COLUMN `orderId` INTEGER NULL;
CREATE INDEX `WalletTransaction_orderId_idx` ON `WalletTransaction`(`orderId`);
