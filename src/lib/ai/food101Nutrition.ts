import { DetectedFoodItem, ProteinConstituent } from "@/types/nutrition";
import { findMatchingVerifiedFood, calculateNutritionFromGrams } from "@/lib/database/foodDatabase";

export interface Food101NutritionSpec {
  displayName: string;
  servingUnit: string;
  weightGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  family?: string;
}

// Per-serving nutrition reference for all 101 classes in swin-finetuned-food101-ONNX
export const FOOD_101_NUTRITION: Record<string, Food101NutritionSpec> = {
  apple_pie: { displayName: "Apple Pie", servingUnit: "slice", weightGrams: 125, calories: 296, protein: 2.4, carbs: 42.5, fat: 13.8, fiber: 2.0, family: "dessert" },
  baby_back_ribs: { displayName: "Baby Back Ribs", servingUnit: "portion (4 ribs)", weightGrams: 180, calories: 490, protein: 34.0, carbs: 14.0, fat: 33.0, family: "meat" },
  baklava: { displayName: "Baklava", servingUnit: "piece", weightGrams: 78, calories: 334, protein: 5.2, carbs: 29.0, fat: 22.6, fiber: 2.0, family: "dessert" },
  beef_carpaccio: { displayName: "Beef Carpaccio", servingUnit: "plate", weightGrams: 120, calories: 210, protein: 22.0, carbs: 2.0, fat: 12.5, family: "meat" },
  beef_tartare: { displayName: "Beef Tartare", servingUnit: "portion", weightGrams: 150, calories: 270, protein: 24.0, carbs: 3.0, fat: 17.5, family: "meat" },
  beet_salad: { displayName: "Beetroot Salad", servingUnit: "bowl", weightGrams: 180, calories: 145, protein: 4.5, carbs: 16.0, fat: 7.2, fiber: 4.1, family: "salad" },
  beignets: { displayName: "Beignets", servingUnit: "2 pieces", weightGrams: 90, calories: 310, protein: 5.5, carbs: 39.0, fat: 14.5, family: "pastry" },
  bibimbap: { displayName: "Bibimbap Rice Bowl", servingUnit: "bowl", weightGrams: 350, calories: 520, protein: 21.0, carbs: 74.0, fat: 15.0, fiber: 5.5, family: "rice" },
  bread_pudding: { displayName: "Bread Pudding", servingUnit: "serving", weightGrams: 140, calories: 310, protein: 7.2, carbs: 46.0, fat: 11.0, family: "dessert" },
  breakfast_burrito: { displayName: "Breakfast Burrito", servingUnit: "wrap", weightGrams: 220, calories: 430, protein: 19.5, carbs: 44.0, fat: 19.0, fiber: 3.8, family: "wrap" },
  bruschetta: { displayName: "Tomato Bruschetta", servingUnit: "2 slices", weightGrams: 110, calories: 215, protein: 5.8, carbs: 28.0, fat: 8.8, fiber: 2.2, family: "bread" },
  caesar_salad: { displayName: "Caesar Salad", servingUnit: "bowl", weightGrams: 200, calories: 280, protein: 11.0, carbs: 12.0, fat: 21.0, fiber: 3.2, family: "salad" },
  cannoli: { displayName: "Cannoli", servingUnit: "piece", weightGrams: 85, calories: 265, protein: 5.4, carbs: 28.0, fat: 14.8, family: "dessert" },
  caprese_salad: { displayName: "Caprese Salad", servingUnit: "plate", weightGrams: 180, calories: 250, protein: 14.0, carbs: 6.5, fat: 18.5, fiber: 1.5, family: "salad" },
  carrot_cake: { displayName: "Carrot Cake", servingUnit: "slice", weightGrams: 130, calories: 415, protein: 5.0, carbs: 52.0, fat: 21.0, fiber: 2.1, family: "dessert" },
  ceviche: { displayName: "Seafood Ceviche", servingUnit: "bowl", weightGrams: 180, calories: 165, protein: 24.0, carbs: 9.0, fat: 3.2, fiber: 1.8, family: "seafood" },
  cheesecake: { displayName: "Cheesecake", servingUnit: "slice", weightGrams: 125, calories: 401, protein: 6.9, carbs: 32.0, fat: 28.0, family: "dessert" },
  cheese_plate: { displayName: "Cheese Plate", servingUnit: "plate", weightGrams: 140, calories: 420, protein: 23.0, carbs: 12.0, fat: 31.0, family: "dairy" },
  chicken_curry: { displayName: "Chicken Curry", servingUnit: "bowl", weightGrams: 220, calories: 335, protein: 26.0, carbs: 14.0, fat: 19.5, fiber: 2.5, family: "curry" },
  chicken_quesadilla: { displayName: "Chicken Quesadilla", servingUnit: "serving", weightGrams: 200, calories: 480, protein: 27.0, carbs: 38.0, fat: 24.0, fiber: 2.8, family: "wrap" },
  chicken_wings: { displayName: "Chicken Wings", servingUnit: "4 pieces", weightGrams: 160, calories: 385, protein: 29.0, carbs: 6.0, fat: 27.0, family: "poultry" },
  chocolate_cake: { displayName: "Chocolate Cake", servingUnit: "slice", weightGrams: 120, calories: 425, protein: 5.5, carbs: 58.0, fat: 19.5, fiber: 2.9, family: "dessert" },
  chocolate_mousse: { displayName: "Chocolate Mousse", servingUnit: "cup", weightGrams: 110, calories: 315, protein: 4.8, carbs: 26.0, fat: 21.5, family: "dessert" },
  churros: { displayName: "Churros", servingUnit: "3 pieces", weightGrams: 100, calories: 360, protein: 4.5, carbs: 43.0, fat: 19.0, family: "pastry" },
  clam_chowder: { displayName: "Clam Chowder Soup", servingUnit: "bowl", weightGrams: 250, calories: 255, protein: 11.5, carbs: 22.0, fat: 13.5, fiber: 1.8, family: "soup" },
  club_sandwich: { displayName: "Club Sandwich", servingUnit: "sandwich", weightGrams: 240, calories: 510, protein: 27.0, carbs: 44.0, fat: 25.0, fiber: 3.4, family: "sandwich" },
  crab_cakes: { displayName: "Crab Cakes", servingUnit: "2 cakes", weightGrams: 150, calories: 310, protein: 20.5, carbs: 16.0, fat: 18.0, family: "seafood" },
  creme_brulee: { displayName: "Creme Brulee", servingUnit: "ramekin", weightGrams: 120, calories: 330, protein: 5.0, carbs: 26.0, fat: 23.0, family: "dessert" },
  croque_madame: { displayName: "Croque Madame", servingUnit: "sandwich", weightGrams: 220, calories: 540, protein: 28.0, carbs: 34.0, fat: 32.0, family: "sandwich" },
  cup_cakes: { displayName: "Cupcake", servingUnit: "piece", weightGrams: 75, calories: 285, protein: 3.0, carbs: 42.0, fat: 12.0, family: "dessert" },
  deviled_eggs: { displayName: "Deviled Eggs", servingUnit: "2 halves", weightGrams: 90, calories: 175, protein: 10.5, carbs: 1.5, fat: 14.0, family: "egg" },
  donuts: { displayName: "Donut", servingUnit: "piece", weightGrams: 65, calories: 260, protein: 3.5, carbs: 31.0, fat: 14.0, family: "pastry" },
  dumplings: { displayName: "Steamed Dumplings / Momos", servingUnit: "6 pieces", weightGrams: 180, calories: 290, protein: 12.0, carbs: 39.0, fat: 9.0, fiber: 2.2, family: "dumpling" },
  edamame: { displayName: "Steamed Edamame", servingUnit: "bowl", weightGrams: 155, calories: 189, protein: 18.4, carbs: 13.8, fat: 8.1, fiber: 8.0, family: "legume" },
  eggs_benedict: { displayName: "Eggs Benedict", servingUnit: "serving", weightGrams: 220, calories: 520, protein: 24.0, carbs: 30.0, fat: 33.5, family: "egg" },
  escargots: { displayName: "Garlic Butter Escargots", servingUnit: "6 pieces", weightGrams: 120, calories: 240, protein: 16.0, carbs: 3.0, fat: 18.0, family: "seafood" },
  falafel: { displayName: "Falafel", servingUnit: "4 pieces", weightGrams: 140, calories: 330, protein: 13.5, carbs: 32.0, fat: 17.5, fiber: 6.2, family: "legume" },
  filet_mignon: { displayName: "Filet Mignon Steak", servingUnit: "portion", weightGrams: 170, calories: 360, protein: 42.0, carbs: 0.5, fat: 20.5, family: "meat" },
  fish_and_chips: { displayName: "Fish and Chips", servingUnit: "plate", weightGrams: 300, calories: 680, protein: 29.0, carbs: 64.0, fat: 34.0, fiber: 4.5, family: "seafood" },
  foie_gras: { displayName: "Foie Gras", servingUnit: "portion", weightGrams: 80, calories: 365, protein: 9.0, carbs: 3.5, fat: 35.0, family: "meat" },
  french_fries: { displayName: "French Fries", servingUnit: "medium portion", weightGrams: 135, calories: 380, protein: 4.5, carbs: 49.0, fat: 18.5, fiber: 4.2, family: "potato" },
  french_onion_soup: { displayName: "French Onion Soup", servingUnit: "bowl", weightGrams: 260, calories: 245, protein: 11.0, carbs: 22.0, fat: 12.5, fiber: 2.2, family: "soup" },
  french_toast: { displayName: "French Toast", servingUnit: "2 slices", weightGrams: 160, calories: 365, protein: 12.0, carbs: 48.0, fat: 13.5, fiber: 2.0, family: "bread" },
  fried_calamari: { displayName: "Fried Calamari", servingUnit: "plate", weightGrams: 150, calories: 330, protein: 22.0, carbs: 24.0, fat: 16.0, family: "seafood" },
  fried_rice: { displayName: "Fried Rice", servingUnit: "bowl", weightGrams: 240, calories: 410, protein: 12.5, carbs: 58.0, fat: 14.0, fiber: 2.5, family: "rice" },
  frozen_yogurt: { displayName: "Frozen Yogurt", servingUnit: "cup", weightGrams: 140, calories: 195, protein: 5.5, carbs: 34.0, fat: 4.0, family: "dessert" },
  garlic_bread: { displayName: "Garlic Bread", servingUnit: "2 slices", weightGrams: 100, calories: 350, protein: 8.2, carbs: 42.0, fat: 16.5, fiber: 2.2, family: "bread" },
  gnocchi: { displayName: "Potato Gnocchi Pasta", servingUnit: "bowl", weightGrams: 220, calories: 360, protein: 9.5, carbs: 64.0, fat: 7.0, fiber: 3.2, family: "pasta" },
  greek_salad: { displayName: "Greek Salad", servingUnit: "bowl", weightGrams: 220, calories: 245, protein: 8.5, carbs: 11.0, fat: 19.0, fiber: 3.6, family: "salad" },
  grilled_cheese_sandwich: { displayName: "Grilled Cheese Sandwich", servingUnit: "sandwich", weightGrams: 150, calories: 415, protein: 15.5, carbs: 35.0, fat: 24.0, fiber: 2.0, family: "sandwich" },
  grilled_salmon: { displayName: "Grilled Salmon Fillet", servingUnit: "fillet", weightGrams: 170, calories: 350, protein: 37.5, carbs: 0.5, fat: 21.0, family: "seafood" },
  guacamole: { displayName: "Guacamole", servingUnit: "bowl", weightGrams: 120, calories: 190, protein: 2.5, carbs: 10.5, fat: 17.0, fiber: 7.8, family: "dip" },
  gyoza: { displayName: "Pan-Seared Gyoza Dumplings", servingUnit: "6 pieces", weightGrams: 160, calories: 280, protein: 11.5, carbs: 35.0, fat: 10.0, fiber: 2.0, family: "dumpling" },
  hamburger: { displayName: "Burger / Hamburger", servingUnit: "burger", weightGrams: 220, calories: 520, protein: 26.0, carbs: 42.0, fat: 27.5, fiber: 2.4, family: "burger" },
  hot_and_sour_soup: { displayName: "Hot and Sour Soup", servingUnit: "bowl", weightGrams: 260, calories: 135, protein: 8.0, carbs: 14.0, fat: 5.0, fiber: 1.5, family: "soup" },
  hot_dog: { displayName: "Hot Dog", servingUnit: "piece", weightGrams: 130, calories: 340, protein: 12.5, carbs: 28.0, fat: 19.5, family: "burger" },
  huevos_rancheros: { displayName: "Huevos Rancheros", servingUnit: "plate", weightGrams: 240, calories: 380, protein: 18.0, carbs: 30.0, fat: 21.0, fiber: 5.0, family: "egg" },
  hummus: { displayName: "Chickpea Hummus", servingUnit: "bowl", weightGrams: 120, calories: 215, protein: 9.2, carbs: 18.0, fat: 12.0, fiber: 6.5, family: "dip" },
  ice_cream: { displayName: "Ice Cream", servingUnit: "2 scoops", weightGrams: 130, calories: 270, protein: 4.5, carbs: 31.0, fat: 14.5, family: "dessert" },
  lasagna: { displayName: "Baked Pasta Lasagna", servingUnit: "slice / portion", weightGrams: 250, calories: 410, protein: 23.0, carbs: 38.0, fat: 18.5, fiber: 3.2, family: "pasta" },
  lobster_bisque: { displayName: "Lobster Bisque Soup", servingUnit: "bowl", weightGrams: 250, calories: 275, protein: 12.0, carbs: 14.0, fat: 19.0, family: "soup" },
  lobster_roll_sandwich: { displayName: "Lobster Roll Sandwich", servingUnit: "roll", weightGrams: 200, calories: 440, protein: 24.0, carbs: 36.0, fat: 22.0, family: "sandwich" },
  macaroni_and_cheese: { displayName: "Macaroni & Cheese Pasta", servingUnit: "bowl", weightGrams: 240, calories: 430, protein: 16.5, carbs: 46.0, fat: 19.5, fiber: 2.2, family: "pasta" },
  macarons: { displayName: "Macarons", servingUnit: "3 pieces", weightGrams: 60, calories: 245, protein: 4.0, carbs: 34.0, fat: 10.5, family: "dessert" },
  miso_soup: { displayName: "Miso Soup", servingUnit: "bowl", weightGrams: 240, calories: 75, protein: 5.5, carbs: 7.5, fat: 2.4, fiber: 1.2, family: "soup" },
  mussels: { displayName: "Steamed Mussels", servingUnit: "bowl", weightGrams: 200, calories: 240, protein: 28.0, carbs: 10.0, fat: 9.0, family: "seafood" },
  nachos: { displayName: "Loaded Nachos", servingUnit: "plate", weightGrams: 220, calories: 560, protein: 18.0, carbs: 56.0, fat: 30.0, fiber: 6.5, family: "snack" },
  omelette: { displayName: "Egg Omelette", servingUnit: "2-egg omelette", weightGrams: 150, calories: 245, protein: 16.5, carbs: 2.5, fat: 18.5, family: "egg" },
  onion_rings: { displayName: "Crispy Onion Rings", servingUnit: "serving", weightGrams: 120, calories: 380, protein: 4.8, carbs: 44.0, fat: 20.5, fiber: 2.4, family: "snack" },
  oysters: { displayName: "Fresh Oysters", servingUnit: "6 pieces", weightGrams: 150, calories: 125, protein: 14.0, carbs: 7.5, fat: 3.8, family: "seafood" },
  pad_thai: { displayName: "Pad Thai Noodles", servingUnit: "plate", weightGrams: 280, calories: 495, protein: 21.0, carbs: 64.0, fat: 17.5, fiber: 3.2, family: "pasta" },
  paella: { displayName: "Seafood & Saffron Paella", servingUnit: "plate", weightGrams: 300, calories: 480, protein: 26.0, carbs: 60.0, fat: 14.5, fiber: 2.8, family: "rice" },
  pancakes: { displayName: "Pancakes", servingUnit: "2 pancakes", weightGrams: 150, calories: 340, protein: 9.0, carbs: 54.0, fat: 9.8, fiber: 1.8, family: "pastry" },
  panna_cotta: { displayName: "Panna Cotta", servingUnit: "cup", weightGrams: 120, calories: 285, protein: 3.8, carbs: 22.0, fat: 20.0, family: "dessert" },
  peking_duck: { displayName: "Peking Duck", servingUnit: "portion", weightGrams: 180, calories: 450, protein: 30.0, carbs: 14.0, fat: 30.5, family: "poultry" },
  pho: { displayName: "Pho Noodle Soup", servingUnit: "bowl", weightGrams: 450, calories: 380, protein: 24.0, carbs: 52.0, fat: 7.5, fiber: 2.0, family: "soup" },
  pizza: { displayName: "Pizza", servingUnit: "2 slices", weightGrams: 220, calories: 585, protein: 25.0, carbs: 73.0, fat: 21.3, fiber: 5.0, family: "pizza" },
  pork_chop: { displayName: "Grilled Pork Chop", servingUnit: "chop", weightGrams: 170, calories: 340, protein: 36.0, carbs: 1.0, fat: 20.5, family: "meat" },
  poutine: { displayName: "Poutine", servingUnit: "bowl", weightGrams: 260, calories: 590, protein: 17.5, carbs: 58.0, fat: 32.0, fiber: 4.5, family: "potato" },
  prime_rib: { displayName: "Prime Rib Roast", servingUnit: "slice", weightGrams: 200, calories: 510, protein: 39.0, carbs: 0.5, fat: 38.0, family: "meat" },
  pulled_pork_sandwich: { displayName: "Pulled Pork Sandwich", servingUnit: "sandwich", weightGrams: 220, calories: 495, protein: 28.0, carbs: 48.0, fat: 21.0, fiber: 2.5, family: "sandwich" },
  ramen: { displayName: "Ramen Noodle Bowl", servingUnit: "bowl", weightGrams: 420, calories: 470, protein: 22.0, carbs: 58.0, fat: 16.0, fiber: 3.0, family: "pasta" },
  ravioli: { displayName: "Stuffed Ravioli Pasta", servingUnit: "plate", weightGrams: 230, calories: 390, protein: 16.0, carbs: 52.0, fat: 13.0, fiber: 3.0, family: "pasta" },
  red_velvet_cake: { displayName: "Red Velvet Cake", servingUnit: "slice", weightGrams: 125, calories: 440, protein: 5.2, carbs: 56.0, fat: 22.0, family: "dessert" },
  risotto: { displayName: "Creamy Risotto", servingUnit: "bowl", weightGrams: 250, calories: 415, protein: 12.0, carbs: 56.0, fat: 15.5, fiber: 2.0, family: "rice" },
  samosa: { displayName: "Samosa", servingUnit: "2 pieces", weightGrams: 130, calories: 340, protein: 6.5, carbs: 41.0, fat: 16.5, fiber: 4.2, family: "snack" },
  sashimi: { displayName: "Fresh Sashimi", servingUnit: "plate (8 slices)", weightGrams: 150, calories: 210, protein: 32.0, carbs: 1.0, fat: 8.0, family: "seafood" },
  scallops: { displayName: "Seared Scallops", servingUnit: "portion", weightGrams: 150, calories: 205, protein: 27.0, carbs: 6.5, fat: 7.5, family: "seafood" },
  seaweed_salad: { displayName: "Seaweed Salad", servingUnit: "bowl", weightGrams: 120, calories: 95, protein: 2.5, carbs: 12.0, fat: 4.5, fiber: 3.2, family: "salad" },
  shrimp_and_grits: { displayName: "Shrimp and Grits", servingUnit: "bowl", weightGrams: 280, calories: 430, protein: 24.0, carbs: 42.0, fat: 18.0, fiber: 2.2, family: "seafood" },
  spaghetti_bolognese: { displayName: "Spaghetti / Pasta Bolognese", servingUnit: "plate", weightGrams: 260, calories: 425, protein: 21.0, carbs: 54.0, fat: 13.5, fiber: 4.2, family: "pasta" },
  spaghetti_carbonara: { displayName: "Pasta Carbonara", servingUnit: "plate", weightGrams: 250, calories: 495, protein: 20.5, carbs: 52.0, fat: 22.5, fiber: 2.5, family: "pasta" },
  spring_rolls: { displayName: "Spring Rolls", servingUnit: "3 pieces", weightGrams: 140, calories: 270, protein: 7.0, carbs: 34.0, fat: 11.5, fiber: 2.8, family: "snack" },
  steak: { displayName: "Grilled Steak", servingUnit: "portion", weightGrams: 200, calories: 430, protein: 48.0, carbs: 0.5, fat: 25.5, family: "meat" },
  strawberry_shortcake: { displayName: "Strawberry Shortcake", servingUnit: "slice", weightGrams: 140, calories: 345, protein: 4.8, carbs: 46.0, fat: 15.5, fiber: 2.2, family: "dessert" },
  sushi: { displayName: "Sushi Rolls", servingUnit: "6 pieces", weightGrams: 190, calories: 295, protein: 12.0, carbs: 50.0, fat: 4.5, fiber: 2.4, family: "rice" },
  tacos: { displayName: "Tacos", servingUnit: "2 tacos", weightGrams: 180, calories: 390, protein: 19.0, carbs: 36.0, fat: 19.0, fiber: 4.8, family: "wrap" },
  takoyaki: { displayName: "Takoyaki", servingUnit: "6 pieces", weightGrams: 160, calories: 310, protein: 12.0, carbs: 36.0, fat: 13.0, family: "snack" },
  tiramisu: { displayName: "Tiramisu", servingUnit: "slice", weightGrams: 125, calories: 380, protein: 6.5, carbs: 38.0, fat: 22.0, family: "dessert" },
  tuna_tartare: { displayName: "Tuna Tartare", servingUnit: "portion", weightGrams: 140, calories: 195, protein: 27.0, carbs: 3.5, fat: 7.5, family: "seafood" },
  waffles: { displayName: "Waffles", servingUnit: "2 waffles", weightGrams: 150, calories: 410, protein: 10.5, carbs: 52.0, fat: 17.5, fiber: 2.0, family: "pastry" },
};

const DISH_PROTEIN_TEMPLATE: Record<string, Array<{ ingredient: string; share: number; category: ProteinConstituent["category"] }>> = {
  spaghetti_bolognese: [
    { ingredient: "Minced meat / sauce", share: 0.55, category: "animal" },
    { ingredient: "Durum wheat pasta", share: 0.35, category: "grain" },
    { ingredient: "Parmesan cheese", share: 0.1, category: "dairy" },
  ],
  spaghetti_carbonara: [
    { ingredient: "Bacon / pancetta & egg yolk", share: 0.52, category: "animal" },
    { ingredient: "Spaghetti pasta", share: 0.32, category: "grain" },
    { ingredient: "Pecorino / Parmesan cheese", share: 0.16, category: "dairy" },
  ],
  macaroni_and_cheese: [
    { ingredient: "Cheddar & cheese sauce", share: 0.62, category: "dairy" },
    { ingredient: "Macaroni wheat pasta", share: 0.38, category: "grain" },
  ],
  lasagna: [
    { ingredient: "Mozzarella & ricotta cheese", share: 0.45, category: "dairy" },
    { ingredient: "Meat / tomato ragu", share: 0.38, category: "animal" },
    { ingredient: "Lasagna pasta sheets", share: 0.17, category: "grain" },
  ],
  ravioli: [
    { ingredient: "Cheese / meat filling", share: 0.6, category: "dairy" },
    { ingredient: "Egg pasta dough", share: 0.4, category: "grain" },
  ],
  gnocchi: [
    { ingredient: "Parmesan / sauce", share: 0.45, category: "dairy" },
    { ingredient: "Wheat flour & potato dough", share: 0.55, category: "grain" },
  ],
  chicken_curry: [
    { ingredient: "Chicken pieces", share: 0.85, category: "animal" },
    { ingredient: "Onion, yogurt & spice gravy", share: 0.15, category: "plant" },
  ],
  samosa: [
    { ingredient: "Spiced potato & green peas", share: 0.52, category: "plant" },
    { ingredient: "Refined wheat pastry shell", share: 0.48, category: "grain" },
  ],
  pizza: [
    { ingredient: "Mozzarella cheese", share: 0.62, category: "dairy" },
    { ingredient: "Wheat pizza crust", share: 0.38, category: "grain" },
  ],
  hamburger: [
    { ingredient: "Grilled patty", share: 0.72, category: "animal" },
    { ingredient: "Burger bun & cheese", share: 0.28, category: "grain" },
  ],
  omelette: [
    { ingredient: "Whole eggs", share: 0.88, category: "animal" },
    { ingredient: "Cheese / vegetables", share: 0.12, category: "dairy" },
  ],
};

const FAMILY_PROTEIN_TEMPLATE: Record<string, Array<{ ingredient: string; share: number; category: ProteinConstituent["category"] }>> = {
  pasta: [
    { ingredient: "Wheat pasta / noodles", share: 0.55, category: "grain" },
    { ingredient: "Sauce / cheese / protein topping", share: 0.45, category: "dairy" },
  ],
  curry: [
    { ingredient: "Primary protein / meat / paneer", share: 0.8, category: "animal" },
    { ingredient: "Gravy & aromatics", share: 0.2, category: "plant" },
  ],
  meat: [{ ingredient: "Lean meat / beef / pork cut", share: 1.0, category: "animal" }],
  poultry: [{ ingredient: "Chicken / poultry meat", share: 0.9, category: "animal" }, { ingredient: "Coating / glaze", share: 0.1, category: "grain" }],
  seafood: [{ ingredient: "Fish / shellfish", share: 0.92, category: "animal" }, { ingredient: "Seasoning / batter", share: 0.08, category: "grain" }],
  egg: [{ ingredient: "Whole eggs", share: 0.85, category: "animal" }, { ingredient: "Accompaniments", share: 0.15, category: "dairy" }],
  dairy: [{ ingredient: "Milk / cheese / dairy", share: 1.0, category: "dairy" }],
  legume: [{ ingredient: "Chickpeas / beans / soybeans", share: 0.85, category: "plant" }, { ingredient: "Herbs & spices", share: 0.15, category: "plant" }],
  salad: [{ ingredient: "Cheese / dressing / nuts", share: 0.6, category: "dairy" }, { ingredient: "Leafy greens & vegetables", share: 0.4, category: "plant" }],
  rice: [{ ingredient: "Meat / egg / seafood mix-ins", share: 0.65, category: "animal" }, { ingredient: "Cooked rice", share: 0.35, category: "grain" }],
  sandwich: [{ ingredient: "Meat / cheese filling", share: 0.72, category: "animal" }, { ingredient: "Bread / roll", share: 0.28, category: "grain" }],
  wrap: [{ ingredient: "Protein filling & beans", share: 0.75, category: "animal" }, { ingredient: "Tortilla / wrap", share: 0.25, category: "grain" }],
  bread: [{ ingredient: "Wheat flour / bread", share: 0.7, category: "grain" }, { ingredient: "Butter / egg / cheese", share: 0.3, category: "dairy" }],
  pastry: [{ ingredient: "Flour & grains", share: 0.6, category: "grain" }, { ingredient: "Milk & eggs", share: 0.4, category: "dairy" }],
  dessert: [{ ingredient: "Milk / cream / eggs", share: 0.7, category: "dairy" }, { ingredient: "Flour / nuts", share: 0.3, category: "grain" }],
  soup: [{ ingredient: "Broth protein / seafood / tofu", share: 0.75, category: "animal" }, { ingredient: "Vegetables / noodles", share: 0.25, category: "plant" }],
};

function buildProteinConstituents(
  key: string,
  family: string | undefined,
  totalProtein: number
): ProteinConstituent[] {
  const template =
    DISH_PROTEIN_TEMPLATE[key] ||
    (family ? FAMILY_PROTEIN_TEMPLATE[family] : undefined) || [
      { ingredient: "Primary dish ingredients", share: 1.0, category: "other" as const },
    ];

  return template.map((entry) => ({
    ingredient: entry.ingredient,
    proteinGrams: Math.round(totalProtein * entry.share * 10) / 10,
    category: entry.category,
  }));
}

function formatReadableFoodLabel(label: string): string {
  return label
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function mapFood101PredictionToItem(
  rawLabel: string,
  confidenceScore: number,
  index = 0
): DetectedFoodItem {
  const normalizedKey = rawLabel.trim().toLowerCase().replace(/\s+/g, "_");
  const spec = FOOD_101_NUTRITION[normalizedKey];
  const displayName = spec?.displayName || formatReadableFoodLabel(normalizedKey);
  const verifiedMatch = findMatchingVerifiedFood(displayName) || findMatchingVerifiedFood(normalizedKey.replace(/_/g, " "));

  // If the Food-101 spec is a specific dish (e.g. Spaghetti Bolognese or Caesar Salad),
  // prefer its calibrated macro profile when verifiedMatch is too generic, or use verifiedMatch for exact Indian/DB staples.
  if (verifiedMatch && (normalizedKey === "samosa" || normalizedKey === "chicken_curry" || !spec)) {
    const grams = spec?.weightGrams || verifiedMatch.gramsPerUnit || 150;
    const calc = calculateNutritionFromGrams(verifiedMatch, grams);
    return {
      id: `item-${Date.now()}-${index}`,
      foodName: verifiedMatch.name,
      matchedFoodId: verifiedMatch.id,
      quantity: Math.max(0.5, Math.round((grams / verifiedMatch.gramsPerUnit) * 10) / 10),
      servingUnit: verifiedMatch.defaultUnit,
      weightGrams: grams,
      calories: calc.calories,
      protein: calc.protein,
      carbohydrates: calc.carbs,
      fat: calc.fat,
      fiber: calc.fiber,
      confidenceScore,
      proteinConstituents: buildProteinConstituents(normalizedKey, spec?.family, calc.protein),
      source: "verified_db",
    };
  }

  const totalProtein = spec?.protein || 12;

  return {
    id: `item-${Date.now()}-${index}`,
    foodName: displayName,
    matchedFoodId: verifiedMatch?.id,
    quantity: 1,
    servingUnit: spec?.servingUnit || "serving",
    weightGrams: spec?.weightGrams || 200,
    calories: spec?.calories || 320,
    protein: totalProtein,
    carbohydrates: spec?.carbs || 38,
    fat: spec?.fat || 13,
    fiber: spec?.fiber,
    confidenceScore,
    proteinConstituents: buildProteinConstituents(normalizedKey, spec?.family, totalProtein),
    source: verifiedMatch ? "verified_db" : "ai_estimate",
  };
}
