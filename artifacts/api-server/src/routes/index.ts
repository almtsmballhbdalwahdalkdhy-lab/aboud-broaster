import { Router, type IRouter } from "express";
import healthRouter from "./health";
import ordersRouter from "./orders";
import adminRouter from "./admin";
import productsRouter from "./products";
import financeRouter from "./finance";
import inventoryRouter from "./inventory";
import staffRouter from "./staff";
import payrollRouter from "./payroll";
import hrRouter from "./hr";
import analyticsRouter from "./analytics";
import assistantRouter from "./assistant";

const router: IRouter = Router();

router.use(healthRouter);
router.use(ordersRouter);
router.use(adminRouter);
router.use(productsRouter);
router.use(financeRouter);
router.use(inventoryRouter);
router.use(staffRouter);
router.use(payrollRouter);
router.use(hrRouter);
router.use(analyticsRouter);
router.use(assistantRouter);

export default router;
