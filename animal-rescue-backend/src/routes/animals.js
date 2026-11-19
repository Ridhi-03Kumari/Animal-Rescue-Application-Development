const express = require('express');
const router = express.Router();
const animalController = require('../controllers/animalController');
const { protect, optionalProtect, authorize } = require('../middleware/auth');

// Public QR Code Lookup (scanned from phone camera or app)
router.get('/qr/:identifier', animalController.lookupByQr);

// Animal Profiles (specific path /case/:caseId before /:id)
router.get('/', optionalProtect, animalController.listAnimals);
router.get('/case/:caseId', optionalProtect, animalController.getAnimalByCaseId);
router.get('/:id', optionalProtect, animalController.getAnimalById);

// Update/Create (Rescuer or Coordinator)
router.post('/', protect, authorize('rescuer', 'coordinator', 'admin'), animalController.createAnimalProfile);
router.patch('/:id', protect, authorize('rescuer', 'coordinator', 'admin'), animalController.updateAnimalProfile);

module.exports = router;
