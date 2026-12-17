-- Pedidos en linea en efectivo pasan solos a cocina si el local lo elige
ALTER TABLE `Restaurant` ADD COLUMN `autoAcceptCash` BOOLEAN NOT NULL DEFAULT false;
