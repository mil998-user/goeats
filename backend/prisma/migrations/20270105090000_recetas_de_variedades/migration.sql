-- Lo que gasta cada variedad o bebida de una lista. Cada local escribe la suya, con sus insumos
CREATE TABLE `ChoiceIngredient` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `choiceId` INTEGER NOT NULL,
  `supplyId` INTEGER NOT NULL,
  `quantity` DOUBLE NOT NULL,
  `units` INTEGER NOT NULL DEFAULT 1,
  UNIQUE INDEX `ChoiceIngredient_choiceId_supplyId_key`(`choiceId`, `supplyId`),
  INDEX `ChoiceIngredient_supplyId_idx`(`supplyId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `ChoiceIngredient` ADD CONSTRAINT `ChoiceIngredient_choiceId_fkey` FOREIGN KEY (`choiceId`) REFERENCES `ListChoice`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `ChoiceIngredient` ADD CONSTRAINT `ChoiceIngredient_supplyId_fkey` FOREIGN KEY (`supplyId`) REFERENCES `Supply`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
