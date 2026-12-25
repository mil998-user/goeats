-- Listas, cajas para armar, combos y horarios de platos: solo los ve quien los activa
ALTER TABLE `Restaurant` ADD COLUMN `menuExtras` BOOLEAN NOT NULL DEFAULT false;

-- Quien ya tenía listas los sigue viendo
UPDATE `Restaurant` SET `menuExtras` = true WHERE `id` IN (SELECT `restaurantId` FROM `ChoiceList`);
